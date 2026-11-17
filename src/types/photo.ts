export type CollectionKind =
  | 'all'
  | 'screenshots'
  | 'favorites'
  | 'album'
  | 'videos'
  | 'month'
  | 'recipe'
  | 'collection'
  | 'similar'
  | 'list';

export interface PhotoAsset {
  id: string;
  uri: string;
  width: number;
  height: number;
  filename: string;
  creationTime: number;
  mediaType?: 'photo' | 'video';
  /** Seconds, for videos. */
  duration?: number;
}

/** A swipe source. Library-backed sources page from the media library; others carry a fixed list. */
export interface PhotoCollection {
  id: string;
  title: string;
  kind: CollectionKind;
  albumId?: string;
  useScreenshotSubtype?: boolean;
  assetCount: number | null;
  mediaTypes?: ('photo' | 'video')[];
  createdAfter?: number;
  createdBefore?: number;
  /** When set, the session reviews exactly these items instead of querying the library. */
  fixed?: boolean;
  /**
   * The fixed list is ranked by something other than date (biggest files, longest videos), so it
   * keeps its own order. Every other list follows the Swipe tab's newest/oldest setting.
   */
  ranked?: boolean;
}

export interface CustomSource extends PhotoCollection {
  createdAt: number;
  assets?: PhotoAsset[];
}

export interface PhotoPage {
  assets: PhotoAsset[];
  endCursor: string;
  hasNextPage: boolean;
  totalCount: number;
}
