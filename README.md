# Flick

A bright, swipe-first camera roll cleaner. Swipe right to keep, swipe left to mark for deletion, then review before anything actually leaves your phone.

Photos never leave the device. There is no account, cloud sync, or backend.

## Launch the app

```bash
npm install
npx expo start
```

Then:

- Scan the QR code with **Expo Go** on a physical iPhone or Android phone.
- Or press `i` / `a` for a simulator (the simulator has little or no photo library, so a real phone is required to verify the product).

## Development build

Expo Go can load photos and request permission. A **development build** is the reliable way to verify limited-library access, native deletion confirmation, and iCloud-backed assets.

```bash
npx expo prebuild
npx expo run:ios
# or
npx expo run:android
```

iOS builds require a Mac. Android builds can be made on this Windows machine if Android Studio / SDK is installed. You can also use EAS:

```bash
npx eas-cli@latest build --profile development --platform ios
npx eas-cli@latest build --profile development --platform android
```

Native configuration lives in `app.json` (photo-library permission strings, bundle IDs, Expo plugins). Do not hand-edit generated `ios/` or `android/` folders.

## Scripts

```bash
npm start           # Expo dev server
npm run typecheck   # tsc --noEmit
npm run lint        # expo lint
```

## Device verification checklist

Do this on a physical phone with a real camera roll:

1. Fresh install → welcome screen → **Let's get swiping** → grant photo access.
2. Confirm real photos appear, newest first, with the correct aspect ratio.
3. Swipe **right** → KEEP stamp, lime feedback, progress increases.
4. Swipe **left** → DELETE stamp, coral feedback, photo is **not** removed from Photos yet.
5. Use the circular Keep / Delete buttons. They must match swipe behavior.
6. Tap **Undo** several times. The previous card should return and counts should reverse.
7. Tap the photo → full-screen preview, pinch-zoom, close, resume the same card.
8. Open **All Photos / Screenshots / Favorites / an album**. Progress is per collection. The same photo cannot be queued twice for deletion.
9. Open **Review deletions**, remove one thumbnail, then confirm delete.
10. Accept the **system** delete dialog. Flick must not report success if you cancel.
11. After a real delete, confirm those photos are gone from the swipe queue.
12. Force-quit and reopen. Session, album, undo history, and pending deletions should restore.
13. Deny permission and confirm the Settings recovery path.
14. If the OS offers limited access, confirm the “add more photos” path.

### Platform deletion behavior

- **iOS:** `deleteAssetsAsync` shows a system confirmation. Deleted items typically move to **Recently Deleted** for 30 days. Flick does not bypass that dialog.
- **Android:** Behavior depends on OS version. Some versions confirm, some delete more permanently. Flick reports success only after reconciling that the assets are actually gone.

These native dialogs and iCloud downloads cannot be fully verified in a simulator or from this Windows workspace.

## Stack

Expo SDK 58, Expo Router, TypeScript, Reanimated, Gesture Handler, Expo Media Library (legacy pagination API for cursor + counts), Expo Image, Expo Haptics, AsyncStorage.
