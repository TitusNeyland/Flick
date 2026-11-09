export type CollectionKind = 'all' | 'screenshots' | 'favorites' | 'album';

export interface PhotoAsset {
  id: string;
  uri: string;
  width: number;
  height: number;
  filename: string;
  creationTime: number;
}

export interface PhotoCollection {
  id: string;
  title: string;
  kind: CollectionKind;
  albumId?: string;
  useScreenshotSubtype?: boolean;
  assetCount: number | null;
}

export interface PhotoPage {
  assets: PhotoAsset[];
  endCursor: string;
  hasNextPage: boolean;
  totalCount: number;
}
