import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';

export function PreviewVideo({
  uri,
  onReady,
  onError,
}: {
  /** A `ph://` library id (iOS) or a file/content URI. */
  uri: string;
  onReady?: () => void;
  onError?: () => void;
}) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    instance.play();
  });

  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay') {
      onReady?.();
    } else if (status === 'error') {
      onError?.();
    }
  });

  useEffect(() => () => player.pause(), [player]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="contain"
      nativeControls
      accessibilityLabel="Video player"
    />
  );
}
