import { makeAsset } from '@/test-utils/fixtures';

import { suggestCollectionNames } from '../keeperStudio';

const at = (year: number, month: number, day: number, hour = 12) => new Date(year, month, day, hour).getTime();

describe('Keeper Studio name suggestions', () => {
  it('suggests a weekend name when every shot is from one weekend', () => {
    const assets = [
      makeAsset('sat', { creationTime: at(2024, 5, 15) }), // Saturday
      makeAsset('sun', { creationTime: at(2024, 5, 16) }),
    ];
    expect(suggestCollectionNames(assets)).toEqual(['Weekend photos', 'June memories', 'Best of June']);
  });

  it('names the month when everything is from one month, and videos as videos', () => {
    const photos = [makeAsset('a', { creationTime: at(2024, 9, 2) }), makeAsset('b', { creationTime: at(2024, 9, 20) })];
    expect(suggestCollectionNames(photos)).toEqual(['October memories', 'Best of October', 'Keepers']);
    const videos = photos.map((asset) => ({ ...asset, mediaType: 'video' as const }));
    expect(suggestCollectionNames(videos)).toEqual(['October videos', 'Best of October', 'Keeper videos']);
  });

  it('uses a season when most of a year is in one season, otherwise the year', () => {
    const summer = [6, 6, 7, 7, 5].map((month, i) => makeAsset(`s${i}`, { creationTime: at(2023, month, 3 + i) }));
    expect(suggestCollectionNames(summer)).toEqual(['Summer highlights', '2023 highlights', 'Keepers']);
    const spread = [0, 4, 8, 11].map((month, i) => makeAsset(`y${i}`, { creationTime: at(2023, month, 3) }));
    expect(suggestCollectionNames(spread)).toEqual(['2023 highlights', 'Keepers']);
  });

  it('skips names that already exist and never invents places or people', () => {
    const assets = [makeAsset('a', { creationTime: at(2024, 9, 2) })];
    const names = suggestCollectionNames(assets, ['october memories']);
    expect(names).toEqual(['Best of October', 'Keepers']);
    expect(suggestCollectionNames([makeAsset('undated', { creationTime: 0 })])).toEqual([]);
  });
});
