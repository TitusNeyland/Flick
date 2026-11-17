import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import * as MediaLibrary from 'expo-media-library/legacy';
import { FlickVision } from '@modules/flick-vision';

import { openDatabase } from '@/db/database';
import {
  albumItemsRepo,
  analysisRepo,
  collectionsRepo,
  customRecipesRepo,
  dismissedRepo,
  distanceRepo,
  goalsRepo,
  historyRepo,
  kvRepo,
  mediaRepo,
  ocrRepo,
  protectedRepo,
  rescuedRepo,
  showdownRepo,
} from '@/db/repositories';
import type { Db } from '@/db/types';
import { findBlurCandidates } from '@/domain/blur';
import { findDuplicateGroups } from '@/domain/duplicates';
import { baselineFor, goalProgress, type GoalCounters } from '@/domain/goals';
import { inboxBaseline } from '@/domain/inbox';
import { CancelToken } from '@/domain/jobs';
import {
  buildProtection,
  DEFAULT_KEEP_RULES,
  parseKeepRules,
  type KeepReason,
  type KeepRules,
} from '@/domain/keepRules';
import { groupSimilarPhotos, MAX_RELEVANT_DISTANCE } from '@/domain/similarity';
import type {
  BlurSensitivity,
  CleanupGoal,
  CleanupHistoryEntry,
  CustomRecipe,
  DuplicateGroup,
  GoalKind,
  MediaAnalysis,
  MediaAsset,
  PhotoCollection,
  ShowdownResult,
  SimilarPhotoGroup,
  SimilaritySensitivity,
} from '@/domain/types';
import {
  analyzeImages,
  computeSimilarity,
  hashDuplicateCandidates,
  indexScreenshotText,
  measureSizes,
  nativeAnalysisAvailable,
  type ScanStage,
  type StageProgress,
} from '@/services/analysisService';
import {
  applyLibraryChanges,
  KV_FIRST_COMPLETED,
  KV_LAST_COMPLETED,
  listUserAlbums,
  quickReconcile,
  scanLibraryMetadata,
  syncProtectedAlbums,
  type AlbumSummary,
} from '@/services/mediaIndex';
import type { PermissionAccess } from '@/types';
import { makeId } from '@/utils/ids';

export interface LibrarySettings {
  memoryRescue: boolean;
  autoAnalyze: boolean;
  blurSensitivity: BlurSensitivity;
  similaritySensitivity: SimilaritySensitivity;
}

const DEFAULT_SETTINGS: LibrarySettings = {
  memoryRescue: true,
  autoAnalyze: true,
  blurSensitivity: 'conservative',
  similaritySensitivity: 'balanced',
};

const KV_KEEP_RULES = 'keepRules';
const KV_INBOX_CAUGHT_UP = 'inbox.caughtUpAt';
/** A full enumeration (which is the only way to notice deletions) at most this often. */
const FULL_SCAN_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** UI progress updates are coalesced to this interval so scanning never floods React. */
const PROGRESS_INTERVAL_MS = 160;
const CHANGE_DEBOUNCE_MS = 2500;

export interface ScanState {
  running: boolean;
  stage: ScanStage | null;
  done: number;
  total: number;
  lastCompletedAt: number | null;
  error: string | null;
  textRunning: boolean;
  textProgress: { done: number; total: number } | null;
}

type MetadataMode = 'full' | 'quick' | 'skip';

/** Rarely-changing data and the actions that change it. */
interface LibraryContextValue {
  ready: boolean;
  dbError: string | null;
  nativeAnalysis: boolean;
  assets: MediaAsset[];
  assetsById: ReadonlyMap<string, MediaAsset>;
  analyses: ReadonlyMap<string, MediaAnalysis>;
  /** Effective protection: manual picks plus Smart Keep Rules. */
  protectedIds: ReadonlySet<string>;
  manualProtectedIds: ReadonlySet<string>;
  protectedList: { assetId: string; protectedAt: number }[];
  keepRules: KeepRules;
  keepReasons: ReadonlyMap<string, KeepReason[]>;
  albums: AlbumSummary[];
  rescuedIds: ReadonlySet<string>;
  collections: PhotoCollection[];
  collectionNamesByAsset: ReadonlyMap<string, string[]>;
  collectionAssetIds: ReadonlySet<string>;
  history: CleanupHistoryEntry[];
  settings: LibrarySettings;
  dismissedGroups: ReadonlySet<string>;
  ocrIndexed: number;
  ocrLengths: ReadonlyMap<string, number>;
  duplicateGroups: DuplicateGroup[];
  similarGroups: SimilarPhotoGroup[];
  blurCandidates: MediaAsset[];
  showdownResults: ReadonlyMap<string, ShowdownResult>;
  showdownKeeperIds: ReadonlySet<string>;
  customRecipes: CustomRecipe[];
  /** Discovery time after which assets count as new for the Cleanup Inbox; `null` before the first full scan. */
  inboxBaseline: number | null;
  setPermissionAccess: (access: PermissionAccess) => void;
  refreshAlbums: () => Promise<void>;
  searchText: (query: string) => Promise<{ id: string; text: string }[]>;
  allScreenshotText: () => Promise<{ id: string; text: string }[]>;
  protect: (ids: string[]) => Promise<void>;
  unprotect: (ids: string[]) => Promise<void>;
  updateKeepRules: (patch: Partial<KeepRules>) => Promise<void>;
  recordRescued: (ids: string[]) => Promise<void>;
  createCollection: (name: string, assetIds?: string[]) => Promise<string>;
  renameCollection: (id: string, name: string) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;
  addToCollection: (id: string, assetIds: string[]) => Promise<void>;
  removeFromCollection: (id: string, assetIds: string[]) => Promise<void>;
  setCollectionCover: (id: string, assetId: string) => Promise<void>;
  syncCollectionToPhotos: (id: string) => Promise<{ added: number; albumTitle: string }>;
  recordHistory: (entry: CleanupHistoryEntry) => Promise<void>;
  markRemoved: (ids: string[]) => Promise<void>;
  dismissGroup: (id: string) => Promise<void>;
  restoreGroup: (id: string) => Promise<void>;
  resetDismissed: () => Promise<void>;
  recordShowdown: (result: ShowdownResult) => Promise<void>;
  clearShowdown: (groupId: string) => Promise<void>;
  saveCustomRecipe: (recipe: CustomRecipe) => Promise<void>;
  removeCustomRecipe: (id: string) => Promise<void>;
  markInboxCaughtUp: () => Promise<void>;
  updateSettings: (patch: Partial<LibrarySettings>) => Promise<void>;
  clearAnalysis: () => Promise<void>;
}

/** Scan progress changes many times a second while analysing; keep it away from everything else. */
interface ScanContextValue {
  scan: ScanState;
  setInteractive: (interactive: boolean) => void;
  startScan: () => void;
  cancelScan: () => void;
  indexText: () => void;
}

/** Counters and goals change on every swipe; only Home and Goals care. */
interface ActivityContextValue {
  counters: GoalCounters;
  goals: CleanupGoal[];
  completedGoal: CleanupGoal | null;
  noteDecision: (assetId: string, action: 'keep' | 'delete', delta: 1 | -1) => void;
  addGoal: (kind: GoalKind, target: number) => Promise<void>;
  removeGoal: (id: string) => Promise<void>;
  reportSessionSeconds: (seconds: number) => void;
  clearCompletedGoal: () => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);
const ScanContext = createContext<ScanContextValue | null>(null);
const ActivityContext = createContext<ActivityContextValue | null>(null);
const ProtectedContext = createContext<ReadonlySet<string>>(new Set());

const idle: ScanState = {
  running: false,
  stage: null,
  done: 0,
  total: 0,
  lastCompletedAt: null,
  error: null,
  textRunning: false,
  textProgress: null,
};

function parseSettings(raw: string | null): LibrarySettings {
  if (!raw) {
    return DEFAULT_SETTINGS;
  }
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<LibrarySettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function numberOrNull(raw: string | undefined | null): number | null {
  const value = Number(raw ?? 0);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Db | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [analyses, setAnalyses] = useState<Map<string, MediaAnalysis>>(new Map());
  const [distances, setDistances] = useState<Map<string, number>>(new Map());
  const [protectedMap, setProtectedMap] = useState<Map<string, number>>(new Map());
  const [keepRules, setKeepRules] = useState<KeepRules>(DEFAULT_KEEP_RULES);
  const [albumsByAsset, setAlbumsByAsset] = useState<Map<string, string[]>>(new Map());
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [rescuedIds, setRescuedIds] = useState<Set<string>>(new Set());
  const [collections, setCollections] = useState<PhotoCollection[]>([]);
  const [history, setHistory] = useState<CleanupHistoryEntry[]>([]);
  const [goals, setGoals] = useState<CleanupGoal[]>([]);
  const [counters, setCounters] = useState<GoalCounters>({ reviewed: 0, screenshotsMarked: 0 });
  const [completedGoal, setCompletedGoal] = useState<CleanupGoal | null>(null);
  const [settings, setSettings] = useState<LibrarySettings>(DEFAULT_SETTINGS);
  const [dismissedGroups, setDismissedGroups] = useState<Set<string>>(new Set());
  const [scan, setScan] = useState<ScanState>(idle);
  const [ocrIndexed, setOcrIndexed] = useState(0);
  const [ocrLengths, setOcrLengths] = useState<Map<string, number>>(new Map());
  const [showdownResults, setShowdownResults] = useState<Map<string, ShowdownResult>>(new Map());
  const [customRecipes, setCustomRecipes] = useState<CustomRecipe[]>([]);
  const [caughtUpAt, setCaughtUpAt] = useState<number | null>(null);
  const [firstScanCompletedAt, setFirstScanCompletedAt] = useState<number | null>(null);
  const [permission, setPermission] = useState<PermissionAccess>('undetermined');

  const dbRef = useRef<Db | null>(null);
  const tokenRef = useRef<CancelToken | null>(null);
  const textTokenRef = useRef<CancelToken | null>(null);
  const interactiveRef = useRef(false);
  const assetsRef = useRef<MediaAsset[]>([]);
  const countersRef = useRef(counters);
  const goalsRef = useRef(goals);
  const keepRulesRef = useRef(keepRules);
  const settingsRef = useRef(settings);
  const lastFullScanRef = useRef<number>(0);
  const pendingModeRef = useRef<MetadataMode | null>(null);
  const counterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const changeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressLast = useRef(0);
  const progressPending = useRef<StageProgress | null>(null);

  assetsRef.current = assets;
  countersRef.current = counters;
  goalsRef.current = goals;
  keepRulesRef.current = keepRules;
  settingsRef.current = settings;

  const assetsById = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
  const assetsByIdRef = useRef(assetsById);
  assetsByIdRef.current = assetsById;

  const reloadAssets = useCallback(async (database: Db) => {
    const next = await mediaRepo.all(database);
    assetsRef.current = next;
    setAssets(next);
    return next;
  }, []);

  const reloadAnalysis = useCallback(async (database: Db, withDistances: boolean) => {
    const nextAnalyses = await analysisRepo.all(database);
    setAnalyses(nextAnalyses);
    if (withDistances) {
      setDistances(await distanceRepo.near(database, MAX_RELEVANT_DISTANCE));
    }
  }, []);

  const reloadCollections = useCallback(async (database: Db) => {
    setCollections(await collectionsRepo.all(database));
  }, []);

  const reloadText = useCallback(async (database: Db) => {
    const [count, lengths] = await Promise.all([ocrRepo.indexedCount(database), ocrRepo.textLengths(database)]);
    setOcrIndexed(count);
    setOcrLengths(lengths);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      try {
        const database = await openDatabase();
        const [
          kv,
          protectedRows,
          rescued,
          collectionRows,
          historyRows,
          goalRows,
          dismissed,
          albumRows,
          showdownRows,
          recipeRows,
        ] = await Promise.all([
          kvRepo.all(database),
          protectedRepo.all(database),
          rescuedRepo.all(database),
          collectionsRepo.all(database),
          historyRepo.all(database),
          goalsRepo.all(database),
          dismissedRepo.all(database),
          albumItemsRepo.all(database),
          showdownRepo.all(database),
          customRecipesRepo.all(database),
        ]);
        if (cancelled) {
          return;
        }
        dbRef.current = database;
        setDb(database);
        setSettings(parseSettings(kv['settings'] ?? null));
        setKeepRules(parseKeepRules(kv[KV_KEEP_RULES]));
        setCounters({
          reviewed: Number(kv['stats.reviewed'] ?? 0) || 0,
          screenshotsMarked: Number(kv['stats.screenshotsMarked'] ?? 0) || 0,
        });
        setProtectedMap(protectedRows);
        setRescuedIds(rescued);
        setCollections(collectionRows);
        setHistory(historyRows);
        setGoals(goalRows);
        setDismissedGroups(dismissed);
        setAlbumsByAsset(albumRows);
        setShowdownResults(showdownRows);
        setCustomRecipes(recipeRows);
        setCaughtUpAt(numberOrNull(kv[KV_INBOX_CAUGHT_UP]));
        setFirstScanCompletedAt(numberOrNull(kv[KV_FIRST_COMPLETED]));
        const last = numberOrNull(kv[KV_LAST_COMPLETED]);
        lastFullScanRef.current = last ?? 0;
        setScan((prev) => ({ ...prev, lastCompletedAt: last }));
        // Assets first so the UI can render; analysis and text follow.
        await reloadAssets(database);
        if (!cancelled) {
          setReady(true);
        }
        await Promise.all([reloadAnalysis(database, true), reloadText(database)]);
      } catch (error) {
        if (!cancelled) {
          setDbError(error instanceof Error ? error.message : 'Local storage is unavailable.');
          setReady(true);
        }
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, [reloadAnalysis, reloadAssets, reloadText]);

  const canRead = permission === 'granted' || permission === 'limited';

  /** Coalesces progress so the scan context updates at most a few times a second. */
  const publishProgress = useCallback((progress: StageProgress) => {
    progressPending.current = progress;
    const flush = () => {
      const pending = progressPending.current;
      progressPending.current = null;
      progressTimer.current = null;
      if (pending) {
        progressLast.current = Date.now();
        setScan((prev) => ({ ...prev, stage: pending.stage, done: pending.done, total: pending.total }));
      }
    };
    if (progressTimer.current) {
      return;
    }
    const wait = Math.max(0, PROGRESS_INTERVAL_MS - (Date.now() - progressLast.current));
    progressTimer.current = setTimeout(flush, wait);
  }, []);

  const runPipeline = useCallback(
    async (metadata: MetadataMode) => {
      const database = dbRef.current;
      if (!database) {
        return;
      }
      if (tokenRef.current) {
        // A pass is already running; remember the strongest request for afterwards.
        if (metadata === 'full' || (metadata === 'quick' && pendingModeRef.current !== 'full')) {
          pendingModeRef.current = metadata;
        }
        return;
      }
      const token = new CancelToken();
      tokenRef.current = token;
      setScan((prev) => ({ ...prev, running: true, error: null, stage: 'library', done: 0, total: 0 }));

      let lastReload = 0;
      const onProgress = (progress: StageProgress) => {
        publishProgress(progress);
        if (progress.stage === 'images' && progress.done - lastReload >= 160) {
          lastReload = progress.done;
          void reloadAnalysis(database, false);
        }
      };
      const options = { token, onProgress, shouldYield: () => interactiveRef.current };

      try {
        let mode = metadata;
        if (mode === 'quick' && Date.now() - lastFullScanRef.current > FULL_SCAN_INTERVAL_MS) {
          mode = 'full';
        }
        if (mode === 'quick') {
          const quick = await quickReconcile(database, token);
          if (!quick.consistent) {
            mode = 'full';
          }
        }
        let fullComplete = false;
        if (mode === 'full') {
          const result = await scanLibraryMetadata(database, token, (done, total) =>
            onProgress({ stage: 'library', done, total }),
          );
          fullComplete = result.complete;
          if (result.complete) {
            // The inbox baseline is the moment indexing finished, not the end of the whole pass,
            // so photos that arrive while analysis is still running count as new.
            const first = numberOrNull(await kvRepo.get(database, KV_FIRST_COMPLETED));
            setFirstScanCompletedAt((prev) => prev ?? first);
          }
          if (result.removedIds.length > 0) {
            await reloadCollections(database);
            setProtectedMap(await protectedRepo.all(database));
          }
        }
        let current = await reloadAssets(database);

        if (!token.cancelled && canRead) {
          try {
            setAlbums(await listUserAlbums());
          } catch {
            // Album listing is cosmetic; the rest of the pass still runs.
          }
          const ruleAlbums = keepRulesRef.current.protectAlbumIds;
          if (ruleAlbums.length > 0) {
            await syncProtectedAlbums(database, ruleAlbums, token, (done, total) =>
              onProgress({ stage: 'albums', done, total }),
            );
            setAlbumsByAsset(await albumItemsRepo.all(database));
          }
        }

        if (!token.cancelled && nativeAnalysisAvailable) {
          await measureSizes(database, options);
          current = await reloadAssets(database);
          const byId = new Map(current.map((asset) => [asset.id, asset]));
          if (!token.cancelled) {
            await analyzeImages(database, byId, options);
          }
          if (!token.cancelled) {
            await hashDuplicateCandidates(database, current, options);
          }
          if (!token.cancelled) {
            await computeSimilarity(database, current, options);
          }
          await reloadAnalysis(database, true);
          if (!token.cancelled && settingsRef.current.autoAnalyze) {
            await indexScreenshotText(database, byId, options);
            await reloadText(database);
          }
        }

        if (!token.cancelled && fullComplete) {
          const now = Date.now();
          lastFullScanRef.current = now;
          setScan((prev) => ({ ...prev, lastCompletedAt: now }));
        }
      } catch (error) {
        setScan((prev) => ({
          ...prev,
          error: error instanceof Error ? error.message : 'The scan stopped unexpectedly.',
        }));
      } finally {
        tokenRef.current = null;
        progressPending.current = null;
        setScan((prev) => ({ ...prev, running: false, stage: null, done: 0, total: 0 }));
        const next = pendingModeRef.current;
        pendingModeRef.current = null;
        if (next && !token.cancelled) {
          void runPipeline(next);
        }
      }
    },
    [canRead, publishProgress, reloadAnalysis, reloadAssets, reloadCollections, reloadText],
  );

  const startScan = useCallback(() => {
    if (canRead) {
      void runPipeline('full');
    }
  }, [canRead, runPipeline]);

  const cancelScan = useCallback(() => {
    pendingModeRef.current = null;
    tokenRef.current?.cancel();
    textTokenRef.current?.cancel();
  }, []);

  useEffect(() => {
    if (ready && db && canRead && settings.autoAnalyze) {
      void runPipeline(lastFullScanRef.current > 0 ? 'quick' : 'full');
    }
  }, [ready, db, canRead, settings.autoAnalyze, runPipeline]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (status) => {
      if (status === 'background') {
        // iOS suspends us shortly after backgrounding; stop cleanly and resume on return.
        tokenRef.current?.cancel();
        textTokenRef.current?.cancel();
      } else if (status === 'active' && settings.autoAnalyze && canRead) {
        void runPipeline('quick');
      }
    });
    return () => sub.remove();
  }, [canRead, runPipeline, settings.autoAnalyze]);

  useEffect(() => {
    if (!canRead) {
      return;
    }
    const sub = MediaLibrary.addListener((event) => {
      const database = dbRef.current;
      const schedule = (mode: MetadataMode) => {
        if (changeTimer.current) {
          clearTimeout(changeTimer.current);
        }
        changeTimer.current = setTimeout(() => {
          changeTimer.current = null;
          void runPipeline(mode);
        }, CHANGE_DEBOUNCE_MS);
      };
      if (database && event.hasIncrementalChanges) {
        void applyLibraryChanges(database, event)
          .then(async ({ changed, removedIds }) => {
            if (removedIds.length > 0) {
              await reloadCollections(database);
              setProtectedMap(await protectedRepo.all(database));
            }
            if (changed > 0 || removedIds.length > 0) {
              await reloadAssets(database);
              schedule('skip');
            }
          })
          .catch(() => schedule('full'));
      } else {
        schedule('full');
      }
    });
    return () => {
      sub.remove();
      if (changeTimer.current) {
        clearTimeout(changeTimer.current);
      }
    };
  }, [canRead, reloadAssets, reloadCollections, runPipeline]);

  useEffect(
    () => () => {
      if (progressTimer.current) {
        clearTimeout(progressTimer.current);
      }
      if (counterTimer.current) {
        clearTimeout(counterTimer.current);
      }
    },
    [],
  );

  const indexText = useCallback(() => {
    const database = dbRef.current;
    if (!database || textTokenRef.current || !nativeAnalysisAvailable) {
      return;
    }
    const token = new CancelToken();
    textTokenRef.current = token;
    setScan((prev) => ({ ...prev, textRunning: true, textProgress: { done: 0, total: 0 } }));
    const byId = new Map(assetsRef.current.map((asset) => [asset.id, asset]));
    void indexScreenshotText(database, byId, {
      token,
      shouldYield: () => interactiveRef.current,
      onProgress: (progress) =>
        setScan((prev) => ({ ...prev, textProgress: { done: progress.done, total: progress.total } })),
    })
      .then(() => reloadText(database))
      .catch(() => undefined)
      .finally(() => {
        textTokenRef.current = null;
        setScan((prev) => ({ ...prev, textRunning: false, textProgress: null }));
      });
  }, [reloadText]);

  /** Albums are listed during every scan, but screens that need them can ask directly. */
  const refreshAlbums = useCallback(async () => {
    if (!canRead) {
      return;
    }
    try {
      setAlbums(await listUserAlbums());
    } catch {
      // Leave the last known list in place.
    }
  }, [canRead]);

  const searchText = useCallback(async (query: string) => {
    const database = dbRef.current;
    return database ? ocrRepo.search(database, query) : [];
  }, []);

  const allScreenshotText = useCallback(async () => {
    const database = dbRef.current;
    return database ? ocrRepo.allText(database) : [];
  }, []);

  const protect = useCallback(async (ids: string[]) => {
    const database = dbRef.current;
    if (!database || ids.length === 0) {
      return;
    }
    const now = Date.now();
    await protectedRepo.add(database, ids, now);
    setProtectedMap((prev) => {
      const next = new Map(prev);
      ids.forEach((id) => {
        if (!next.has(id)) {
          next.set(id, now);
        }
      });
      return next;
    });
  }, []);

  const unprotect = useCallback(async (ids: string[]) => {
    const database = dbRef.current;
    if (!database || ids.length === 0) {
      return;
    }
    await protectedRepo.remove(database, ids);
    setProtectedMap((prev) => {
      const next = new Map(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  }, []);

  const updateKeepRules = useCallback(async (patch: Partial<KeepRules>) => {
    const database = dbRef.current;
    const next = { ...keepRulesRef.current, ...patch };
    keepRulesRef.current = next;
    setKeepRules(next);
    if (!database) {
      return;
    }
    await kvRepo.set(database, KV_KEEP_RULES, JSON.stringify(next));
    if (patch.protectAlbumIds) {
      const token = new CancelToken();
      await syncProtectedAlbums(database, next.protectAlbumIds, token, () => undefined);
      setAlbumsByAsset(await albumItemsRepo.all(database));
    }
  }, []);

  const recordRescued = useCallback(async (ids: string[]) => {
    const database = dbRef.current;
    if (!database || ids.length === 0) {
      return;
    }
    await rescuedRepo.add(database, ids);
    setRescuedIds((prev) => new Set([...prev, ...ids]));
  }, []);

  const withCollections = useCallback(
    async (task: (database: Db) => Promise<void>) => {
      const database = dbRef.current;
      if (!database) {
        throw new Error('Local storage is not ready yet.');
      }
      await task(database);
      await reloadCollections(database);
    },
    [reloadCollections],
  );

  const createCollection = useCallback(
    async (name: string, assetIds: string[] = []) => {
      const id = makeId('col');
      await withCollections(async (database) => {
        await collectionsRepo.create(database, id, name);
        if (assetIds.length > 0) {
          await collectionsRepo.addItems(database, id, assetIds);
          await collectionsRepo.setCover(database, id, assetIds[0] ?? null);
        }
      });
      return id;
    },
    [withCollections],
  );

  const renameCollection = useCallback(
    (id: string, name: string) => withCollections((database) => collectionsRepo.rename(database, id, name)),
    [withCollections],
  );

  const deleteCollection = useCallback(
    (id: string) => withCollections((database) => collectionsRepo.remove(database, id)),
    [withCollections],
  );

  const addToCollection = useCallback(
    (id: string, assetIds: string[]) =>
      withCollections(async (database) => {
        await collectionsRepo.addItems(database, id, assetIds);
        const existing = (await collectionsRepo.all(database)).find((item) => item.id === id);
        if (existing && !existing.coverAssetId && assetIds[0]) {
          await collectionsRepo.setCover(database, id, assetIds[0]);
        }
      }),
    [withCollections],
  );

  const removeFromCollection = useCallback(
    (id: string, assetIds: string[]) =>
      withCollections((database) => collectionsRepo.removeItems(database, id, assetIds)),
    [withCollections],
  );

  const setCollectionCover = useCallback(
    (id: string, assetId: string) =>
      withCollections((database) => collectionsRepo.setCover(database, id, assetId)),
    [withCollections],
  );

  const syncCollectionToPhotos = useCallback(
    async (id: string) => {
      const database = dbRef.current;
      const collection = (database ? await collectionsRepo.all(database) : []).find(
        (item) => item.id === id,
      );
      if (!database || !collection) {
        throw new Error('That collection no longer exists.');
      }
      const ids = collection.assetIds.filter((assetId) => assetsByIdRef.current.has(assetId));
      if (ids.length === 0) {
        throw new Error('Add some photos to this collection first.');
      }
      let albumId = collection.syncedAlbumId;
      if (albumId) {
        try {
          await MediaLibrary.addAssetsToAlbumAsync(ids, albumId, false);
          return { added: ids.length, albumTitle: collection.name };
        } catch {
          albumId = null;
        }
      }
      const [first, ...rest] = ids;
      const album = await MediaLibrary.createAlbumAsync(collection.name, first, false);
      if (rest.length > 0) {
        await MediaLibrary.addAssetsToAlbumAsync(rest, album, false);
      }
      await collectionsRepo.setSyncedAlbum(database, id, album.id);
      await reloadCollections(database);
      return { added: ids.length, albumTitle: album.title };
    },
    [reloadCollections],
  );

  const recordHistory = useCallback(async (entry: CleanupHistoryEntry) => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    await historyRepo.add(database, entry);
    setHistory((prev) => [entry, ...prev]);
  }, []);

  const markRemoved = useCallback(
    async (ids: string[]) => {
      const database = dbRef.current;
      if (!database || ids.length === 0) {
        return;
      }
      await mediaRepo.removeMany(database, ids);
      await collectionsRepo.pruneAssets(database, ids);
      const gone = new Set(ids);
      setAssets((prev) => prev.filter((asset) => !gone.has(asset.id)));
      setProtectedMap((prev) => {
        const next = new Map(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
      await reloadCollections(database);
    },
    [reloadCollections],
  );

  const dismissGroup = useCallback(async (id: string) => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    await dismissedRepo.add(database, id);
    setDismissedGroups((prev) => new Set([...prev, id]));
  }, []);

  const restoreGroup = useCallback(async (id: string) => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    await dismissedRepo.remove(database, id);
    setDismissedGroups((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const resetDismissed = useCallback(async () => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    await dismissedRepo.clear(database);
    setDismissedGroups(new Set());
  }, []);

  const recordShowdown = useCallback(async (result: ShowdownResult) => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    await showdownRepo.save(database, result);
    setShowdownResults((prev) => new Map(prev).set(result.groupId, result));
  }, []);

  const clearShowdown = useCallback(async (groupId: string) => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    await showdownRepo.remove(database, groupId);
    setShowdownResults((prev) => {
      const next = new Map(prev);
      next.delete(groupId);
      return next;
    });
  }, []);

  const saveCustomRecipe = useCallback(async (recipe: CustomRecipe) => {
    const database = dbRef.current;
    if (!database) {
      throw new Error('Local storage is not ready yet.');
    }
    await customRecipesRepo.save(database, recipe);
    setCustomRecipes(await customRecipesRepo.all(database));
  }, []);

  const removeCustomRecipe = useCallback(async (id: string) => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    await customRecipesRepo.remove(database, id);
    setCustomRecipes((prev) => prev.filter((recipe) => recipe.id !== id));
  }, []);

  const markInboxCaughtUp = useCallback(async () => {
    const database = dbRef.current;
    const now = Date.now();
    setCaughtUpAt(now);
    if (database) {
      await kvRepo.set(database, KV_INBOX_CAUGHT_UP, String(now));
    }
  }, []);

  const updateSettings = useCallback(async (patch: Partial<LibrarySettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    const database = dbRef.current;
    if (database) {
      await kvRepo.set(database, 'settings', JSON.stringify(next));
    }
  }, []);

  const persistCounters = useCallback(() => {
    if (counterTimer.current) {
      clearTimeout(counterTimer.current);
    }
    counterTimer.current = setTimeout(() => {
      const database = dbRef.current;
      if (!database) {
        return;
      }
      void kvRepo.set(database, 'stats.reviewed', String(countersRef.current.reviewed));
      void kvRepo.set(database, 'stats.screenshotsMarked', String(countersRef.current.screenshotsMarked));
    }, 600);
  }, []);

  const completeGoalsIfNeeded = useCallback((nextCounters: GoalCounters, nextGoals: CleanupGoal[]) => {
    const database = dbRef.current;
    let changed = false;
    const updated = nextGoals.map((goal) => {
      if (goal.completedAt == null && goalProgress(goal, nextCounters) >= goal.target) {
        changed = true;
        const done = { ...goal, completedAt: Date.now() };
        if (database) {
          void goalsRepo.update(database, goal.id, { completedAt: done.completedAt, progress: goal.progress });
        }
        setCompletedGoal(done);
        return done;
      }
      return goal;
    });
    if (changed) {
      goalsRef.current = updated;
      setGoals(updated);
    }
  }, []);

  const noteDecision = useCallback(
    (assetId: string, action: 'keep' | 'delete', delta: 1 | -1) => {
      const asset = assetsByIdRef.current.get(assetId);
      const next = {
        reviewed: Math.max(0, countersRef.current.reviewed + delta),
        screenshotsMarked: Math.max(
          0,
          countersRef.current.screenshotsMarked + (action === 'delete' && asset?.isScreenshot ? delta : 0),
        ),
      };
      countersRef.current = next;
      setCounters(next);
      persistCounters();
      if (delta > 0) {
        completeGoalsIfNeeded(next, goalsRef.current);
      }
    },
    [completeGoalsIfNeeded, persistCounters],
  );

  const addGoal = useCallback(async (kind: GoalKind, target: number) => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    const goal: CleanupGoal = {
      id: makeId('goal'),
      kind,
      target,
      baseline: baselineFor(kind, countersRef.current),
      progress: 0,
      createdAt: Date.now(),
      completedAt: null,
    };
    await goalsRepo.add(database, goal);
    setGoals((prev) => [goal, ...prev]);
  }, []);

  const removeGoal = useCallback(async (id: string) => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    await goalsRepo.remove(database, id);
    setGoals((prev) => prev.filter((goal) => goal.id !== id));
  }, []);

  const reportSessionSeconds = useCallback(
    (seconds: number) => {
      const database = dbRef.current;
      let changed = false;
      const updated = goalsRef.current.map((goal) => {
        if (goal.kind !== 'session' || goal.completedAt != null || seconds <= goal.progress) {
          return goal;
        }
        changed = true;
        const next = { ...goal, progress: Math.min(goal.target, Math.floor(seconds)) };
        if (database) {
          void goalsRepo.update(database, goal.id, { progress: next.progress });
        }
        return next;
      });
      if (changed) {
        goalsRef.current = updated;
        setGoals(updated);
        completeGoalsIfNeeded(countersRef.current, updated);
      }
    },
    [completeGoalsIfNeeded],
  );

  const clearCompletedGoal = useCallback(() => setCompletedGoal(null), []);

  const clearAnalysis = useCallback(async () => {
    const database = dbRef.current;
    if (!database) {
      return;
    }
    tokenRef.current?.cancel();
    await analysisRepo.clear(database);
    await FlickVision?.clearFeaturePrints();
    await reloadAnalysis(database, true);
  }, [reloadAnalysis]);

  const setInteractive = useCallback((interactive: boolean) => {
    interactiveRef.current = interactive;
  }, []);

  const manualProtectedIds = useMemo(() => new Set(protectedMap.keys()), [protectedMap]);
  const protectedList = useMemo(
    () =>
      [...protectedMap.entries()]
        .filter(([id]) => assetsById.has(id) || assetsById.size === 0)
        .map(([assetId, protectedAt]) => ({ assetId, protectedAt }))
        .sort((a, b) => b.protectedAt - a.protectedAt),
    [assetsById, protectedMap],
  );

  const collectionNamesByAsset = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const collection of collections) {
      for (const assetId of collection.assetIds) {
        const list = map.get(assetId);
        if (list) {
          list.push(collection.name);
        } else {
          map.set(assetId, [collection.name]);
        }
      }
    }
    return map;
  }, [collections]);

  const collectionAssetIds = useMemo(
    () => new Set(collectionNamesByAsset.keys()),
    [collectionNamesByAsset],
  );

  const albumTitles = useMemo(() => new Map(albums.map((album) => [album.id, album.title])), [albums]);

  const protection = useMemo(
    () =>
      buildProtection(assets, keepRules, {
        manualProtectedIds,
        collectionNamesByAsset,
        albumsByAsset,
        albumTitles,
        analyses,
        ocrLengths,
      }),
    [albumTitles, albumsByAsset, analyses, assets, collectionNamesByAsset, keepRules, manualProtectedIds, ocrLengths],
  );

  const duplicateGroups = useMemo(
    () => findDuplicateGroups(assets, analyses, { protectedIds: protection.protectedIds, collectionAssetIds }),
    [analyses, assets, collectionAssetIds, protection.protectedIds],
  );

  const similarGroups = useMemo(
    () => groupSimilarPhotos(assets, analyses, distances, settings.similaritySensitivity),
    [analyses, assets, distances, settings.similaritySensitivity],
  );

  const blurCandidates = useMemo(
    () => findBlurCandidates(assets, analyses, settings.blurSensitivity),
    [analyses, assets, settings.blurSensitivity],
  );

  const showdownKeeperIds = useMemo(() => {
    const ids = new Set<string>();
    for (const result of showdownResults.values()) {
      result.keeperIds.forEach((id) => ids.add(id));
    }
    return ids;
  }, [showdownResults]);

  const inboxBaselineValue = useMemo(
    () => inboxBaseline({ caughtUpAt, history, firstScanCompletedAt }),
    [caughtUpAt, firstScanCompletedAt, history],
  );

  const value = useMemo<LibraryContextValue>(
    () => ({
      ready,
      dbError,
      nativeAnalysis: nativeAnalysisAvailable,
      assets,
      assetsById,
      analyses,
      protectedIds: protection.protectedIds,
      manualProtectedIds,
      protectedList,
      keepRules,
      keepReasons: protection.reasons,
      albums,
      rescuedIds,
      collections,
      collectionNamesByAsset,
      collectionAssetIds,
      history,
      settings,
      dismissedGroups,
      ocrIndexed,
      ocrLengths,
      duplicateGroups,
      similarGroups,
      blurCandidates,
      showdownResults,
      showdownKeeperIds,
      customRecipes,
      inboxBaseline: inboxBaselineValue,
      setPermissionAccess: setPermission,
      refreshAlbums,
      searchText,
      allScreenshotText,
      protect,
      unprotect,
      updateKeepRules,
      recordRescued,
      createCollection,
      renameCollection,
      deleteCollection,
      addToCollection,
      removeFromCollection,
      setCollectionCover,
      syncCollectionToPhotos,
      recordHistory,
      markRemoved,
      dismissGroup,
      restoreGroup,
      resetDismissed,
      recordShowdown,
      clearShowdown,
      saveCustomRecipe,
      removeCustomRecipe,
      markInboxCaughtUp,
      updateSettings,
      clearAnalysis,
    }),
    [
      ready,
      dbError,
      assets,
      assetsById,
      analyses,
      protection,
      manualProtectedIds,
      protectedList,
      keepRules,
      albums,
      rescuedIds,
      collections,
      collectionNamesByAsset,
      collectionAssetIds,
      history,
      settings,
      dismissedGroups,
      ocrIndexed,
      ocrLengths,
      duplicateGroups,
      similarGroups,
      blurCandidates,
      showdownResults,
      showdownKeeperIds,
      customRecipes,
      inboxBaselineValue,
      refreshAlbums,
      searchText,
      allScreenshotText,
      protect,
      unprotect,
      updateKeepRules,
      recordRescued,
      createCollection,
      renameCollection,
      deleteCollection,
      addToCollection,
      removeFromCollection,
      setCollectionCover,
      syncCollectionToPhotos,
      recordHistory,
      markRemoved,
      dismissGroup,
      restoreGroup,
      resetDismissed,
      recordShowdown,
      clearShowdown,
      saveCustomRecipe,
      removeCustomRecipe,
      markInboxCaughtUp,
      updateSettings,
      clearAnalysis,
    ],
  );

  const scanValue = useMemo<ScanContextValue>(
    () => ({ scan, setInteractive, startScan, cancelScan, indexText }),
    [cancelScan, indexText, scan, setInteractive, startScan],
  );

  const activityValue = useMemo<ActivityContextValue>(
    () => ({
      counters,
      goals,
      completedGoal,
      noteDecision,
      addGoal,
      removeGoal,
      reportSessionSeconds,
      clearCompletedGoal,
    }),
    [addGoal, clearCompletedGoal, completedGoal, counters, goals, noteDecision, removeGoal, reportSessionSeconds],
  );

  return (
    <LibraryContext.Provider value={value}>
      <ProtectedContext.Provider value={protection.protectedIds}>
        <ActivityContext.Provider value={activityValue}>
          <ScanContext.Provider value={scanValue}>{children}</ScanContext.Provider>
        </ActivityContext.Provider>
      </ProtectedContext.Provider>
    </LibraryContext.Provider>
  );
}

export function useLibrary(): LibraryContextValue {
  const value = useContext(LibraryContext);
  if (!value) {
    throw new Error('useLibrary must be used within LibraryProvider');
  }
  return value;
}

export function useScan(): ScanContextValue {
  const value = useContext(ScanContext);
  if (!value) {
    throw new Error('useScan must be used within LibraryProvider');
  }
  return value;
}

export function useActivity(): ActivityContextValue {
  const value = useContext(ActivityContext);
  if (!value) {
    throw new Error('useActivity must be used within LibraryProvider');
  }
  return value;
}

/** The effective protected set alone: safe to read from hot components like the swipe card. */
export function useProtectedIds(): ReadonlySet<string> {
  return useContext(ProtectedContext);
}
