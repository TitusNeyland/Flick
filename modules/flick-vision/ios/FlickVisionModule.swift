import CoreGraphics
import CryptoKit
import ExpoModulesCore
import Photos
import StoreKit
import UIKit
import Vision

/// On-device analysis for Flick. Every function reads from PhotoKit with network access disabled,
/// so iCloud-only originals are reported as unavailable instead of being downloaded.
public class FlickVisionModule: Module {
  private let queue = DispatchQueue(label: "com.flick.vision", qos: .utility)

  public func definition() -> ModuleDefinition {
    Name("FlickVision")

    AsyncFunction("getAssetDetails") { (ids: [String], promise: Promise) in
      self.queue.async {
        promise.resolve(self.assetDetails(ids))
      }
    }

    AsyncFunction("analyzeImages") { (ids: [String], promise: Promise) in
      self.queue.async {
        promise.resolve(self.analyze(ids))
      }
    }

    AsyncFunction("featurePrintDistances") { (pairs: [[String]], promise: Promise) in
      self.queue.async {
        promise.resolve(self.distances(pairs))
      }
    }

    AsyncFunction("hashOriginals") { (ids: [String], promise: Promise) in
      self.queue.async {
        promise.resolve(self.hashOriginals(ids))
      }
    }

    AsyncFunction("recognizeText") { (ids: [String], promise: Promise) in
      self.queue.async {
        promise.resolve(self.recognizeText(ids))
      }
    }

    AsyncFunction("clearFeaturePrints") { (promise: Promise) in
      self.queue.async {
        if let dir = self.printsDirectory() {
          try? FileManager.default.removeItem(at: dir)
        }
        promise.resolve(true)
      }
    }

    AsyncFunction("shareAssets") { (ids: [String], promise: Promise) in
      self.queue.async {
        self.shareAssets(ids, promise: promise)
      }
    }

    AsyncFunction("showStoreProduct") { (itemId: String, promise: Promise) in
      DispatchQueue.main.async {
        self.presentStoreProduct(itemId, promise: promise)
      }
    }

    // Own queue, so playing a video never waits behind a library scan.
    AsyncFunction("exportVideo") { (id: String, allowNetwork: Bool, promise: Promise) in
      self.videoQueue.async {
        self.exportVideo(id, allowNetwork: allowNetwork, promise: promise)
      }
    }
  }

  // MARK: - Playable copies of videos

  private let videoQueue = DispatchQueue(label: "com.flick.video", qos: .userInitiated)

  /// Copies a library video (its current edit, if any) into Flick's caches and resolves the
  /// file URL, or `nil`. Some videos only exist as Photos-internal files the app may not open by
  /// path; a copy written by `PHAssetResourceManager` always can be. Only the latest copy is kept.
  private func exportVideo(_ rawId: String, allowNetwork: Bool, promise: Promise) {
    let id = rawId.hasPrefix("ph://") ? String(rawId.dropFirst(5)) : rawId
    guard let asset = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject,
          asset.mediaType == .video else {
      promise.resolve(nil)
      return
    }
    let resources = PHAssetResource.assetResources(for: asset)
    guard let resource = resources.first(where: { $0.type == .fullSizeVideo })
      ?? resources.first(where: { $0.type == .video }) else {
      promise.resolve(nil)
      return
    }
    guard let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else {
      promise.resolve(nil)
      return
    }
    let dir = caches.appendingPathComponent("flick-videos", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)

    let ext = (resource.originalFilename as NSString).pathExtension
    let edited = Int(asset.modificationDate?.timeIntervalSince1970 ?? 0)
    let safeId = id.replacingOccurrences(of: "/", with: "_")
    let file = dir.appendingPathComponent("\(safeId)-\(edited).\(ext.isEmpty ? "mov" : ext)")
    if FileManager.default.fileExists(atPath: file.path) {
      promise.resolve(file.absoluteString)
      return
    }

    // Videos can be large: drop earlier copies before writing a new one.
    if let old = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) {
      old.forEach { try? FileManager.default.removeItem(at: $0) }
    }

    let partial = dir.appendingPathComponent("\(safeId).part")
    let options = PHAssetResourceRequestOptions()
    options.isNetworkAccessAllowed = allowNetwork
    PHAssetResourceManager.default().writeData(for: resource, toFile: partial, options: options) { error in
      guard error == nil else {
        try? FileManager.default.removeItem(at: partial)
        promise.resolve(nil)
        return
      }
      do {
        try FileManager.default.moveItem(at: partial, to: file)
        promise.resolve(file.absoluteString)
      } catch {
        try? FileManager.default.removeItem(at: partial)
        promise.resolve(nil)
      }
    }
  }

  // MARK: - App Store product sheet

  /// StoreKit holds its delegate weakly, so the module keeps it alive while the sheet is up.
  private var storeDelegate: StoreSheetDelegate?

  /// Loads an App Store page and presents it inside the app. Resolves "shown" once the page is
  /// on screen, or "unavailable" so the caller can fall back to opening a link.
  private func presentStoreProduct(_ itemId: String, promise: Promise) {
    guard let number = Int(itemId), number > 0 else {
      promise.resolve("unavailable")
      return
    }
    let sheet = SKStoreProductViewController()
    let delegate = StoreSheetDelegate { [weak self] in
      self?.storeDelegate = nil
    }
    storeDelegate = delegate
    sheet.delegate = delegate
    let parameters = [SKStoreProductParameterITunesItemIdentifier: NSNumber(value: number)]
    sheet.loadProduct(withParameters: parameters) { [weak self] loaded, _ in
      DispatchQueue.main.async {
        guard loaded, let controller = self?.appContext?.utilities?.currentViewController() else {
          self?.storeDelegate = nil
          promise.resolve("unavailable")
          return
        }
        controller.present(sheet, animated: true)
        promise.resolve("shown")
      }
    }
  }

  // MARK: - PhotoKit helpers

  private func fetchAssets(_ ids: [String]) -> [String: PHAsset] {
    var map: [String: PHAsset] = [:]
    guard !ids.isEmpty else { return map }
    let result = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil)
    result.enumerateObjects { asset, _, _ in
      map[asset.localIdentifier] = asset
    }
    return map
  }

  private func loadImage(_ asset: PHAsset, maxSide: CGFloat) -> CGImage? {
    let options = PHImageRequestOptions()
    options.isSynchronous = true
    options.isNetworkAccessAllowed = false
    options.deliveryMode = .highQualityFormat
    options.resizeMode = .fast
    var output: CGImage?
    PHImageManager.default().requestImage(
      for: asset,
      targetSize: CGSize(width: maxSide, height: maxSide),
      contentMode: .aspectFit,
      options: options
    ) { image, _ in
      output = image?.cgImage
    }
    return output
  }

  /// Renders an image into an 8-bit grayscale buffer of exactly `width` x `height` pixels.
  private func grayscale(_ image: CGImage, width: Int, height: Int) -> [UInt8]? {
    guard width > 0, height > 0 else { return nil }
    var pixels = [UInt8](repeating: 0, count: width * height)
    let space = CGColorSpaceCreateDeviceGray()
    let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
      guard let context = CGContext(
        data: buffer.baseAddress,
        width: width,
        height: height,
        bitsPerComponent: 8,
        bytesPerRow: width,
        space: space,
        bitmapInfo: CGImageAlphaInfo.none.rawValue
      ) else {
        return false
      }
      context.interpolationQuality = .medium
      context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
      return true
    }
    return drawn ? pixels : nil
  }

  // MARK: - Asset details

  private func assetDetails(_ ids: [String]) -> [[String: Any]] {
    let assets = fetchAssets(ids)
    let sizeSelector = NSSelectorFromString("fileSize")
    return ids.map { id -> [String: Any] in
      guard let asset = assets[id] else {
        return ["id": id, "exists": false]
      }
      var row: [String: Any] = [
        "id": id,
        "exists": true,
        "isFavorite": asset.isFavorite,
      ]
      var primary: Int64 = 0
      var paired: Int64 = 0
      var measured = false
      for resource in PHAssetResource.assetResources(for: asset) {
        guard resource.responds(to: sizeSelector),
              let number = resource.value(forKey: "fileSize") as? NSNumber else {
          continue
        }
        measured = true
        switch resource.type {
        case .pairedVideo, .fullSizePairedVideo, .adjustmentBasePairedVideo:
          paired += number.int64Value
        default:
          primary += number.int64Value
        }
      }
      if measured {
        row["fileSize"] = Double(primary)
        row["pairedVideoSize"] = Double(paired)
      }
      return row
    }
  }

  // MARK: - Image analysis

  private func analyze(_ ids: [String]) -> [[String: Any]] {
    let assets = fetchAssets(ids)
    return ids.map { id -> [String: Any] in
      autoreleasepool { () -> [String: Any] in
        guard let asset = assets[id] else {
          return ["id": id, "status": "missing"]
        }
        guard let image = loadImage(asset, maxSide: 512) else {
          return ["id": id, "status": "unavailable"]
        }

        var row: [String: Any] = ["id": id, "status": "ok"]
        let longSide = max(image.width, image.height)
        let scale = min(1.0, 512.0 / Double(max(longSide, 1)))
        let width = max(3, Int(Double(image.width) * scale))
        let height = max(3, Int(Double(image.height) * scale))

        if let pixels = grayscale(image, width: width, height: height) {
          let stats = laplacianStats(pixels, width: width, height: height)
          row["sharpness"] = stats.variance
          row["sharpnessMaxTile"] = stats.maxTile
          let exposure = exposureStats(pixels)
          row["meanLuma"] = exposure.mean
          row["darkClip"] = exposure.dark
          row["brightClip"] = exposure.bright
        }

        if let hashPixels = grayscale(image, width: 9, height: 8) {
          row["dhash"] = differenceHash(hashPixels)
        }

        // One handler serves both Vision requests so the image is only prepared once.
        let printRequest = VNGenerateImageFeaturePrintRequest()
        let documentRequest = VNDetectDocumentSegmentationRequest()
        let handler = VNImageRequestHandler(cgImage: image, options: [:])
        do {
          try handler.perform([printRequest, documentRequest])
        } catch {
          // Fall through: whichever request produced results is still read below.
        }

        if let observation = printRequest.results?.first, let url = printURL(id) {
          do {
            let data = try NSKeyedArchiver.archivedData(
              withRootObject: observation,
              requiringSecureCoding: true
            )
            try data.write(to: url, options: .atomic)
            row["hasFeaturePrint"] = true
            row["printRevision"] = printRequest.revision
          } catch {
            row["hasFeaturePrint"] = false
          }
        } else {
          row["hasFeaturePrint"] = false
        }

        // Document segmentation reports a confidence for "this frame contains a document";
        // no detection is reported as 0 so the caller can tell "measured, nothing found" apart
        // from "never measured".
        if let document = documentRequest.results?.max(by: { $0.confidence < $1.confidence }) {
          row["documentConfidence"] = Double(document.confidence)
        } else {
          row["documentConfidence"] = 0.0
        }

        return row
      }
    }
  }

  /// Variance of a 4-neighbour Laplacian over the whole frame, plus the highest variance of any
  /// cell in a 4x4 grid. A sharp subject against a blurred background keeps a high `maxTile`.
  private func laplacianStats(_ px: [UInt8], width: Int, height: Int) -> (variance: Double, maxTile: Double) {
    guard width >= 3, height >= 3 else { return (0, 0) }
    let tiles = 4
    var sum = 0.0
    var sumSq = 0.0
    var count = 0.0
    var tileSum = [Double](repeating: 0, count: tiles * tiles)
    var tileSq = [Double](repeating: 0, count: tiles * tiles)
    var tileCount = [Double](repeating: 0, count: tiles * tiles)

    for y in 1..<(height - 1) {
      let tileY = min(tiles - 1, y * tiles / height)
      for x in 1..<(width - 1) {
        let i = y * width + x
        let value = Double(px[i - width]) + Double(px[i + width]) + Double(px[i - 1]) + Double(px[i + 1]) - 4 * Double(px[i])
        sum += value
        sumSq += value * value
        count += 1
        let tile = tileY * tiles + min(tiles - 1, x * tiles / width)
        tileSum[tile] += value
        tileSq[tile] += value * value
        tileCount[tile] += 1
      }
    }

    let mean = count > 0 ? sum / count : 0
    let variance = count > 0 ? sumSq / count - mean * mean : 0
    var maxTile = 0.0
    for tile in 0..<(tiles * tiles) where tileCount[tile] > 0 {
      let tileMean = tileSum[tile] / tileCount[tile]
      maxTile = max(maxTile, tileSq[tile] / tileCount[tile] - tileMean * tileMean)
    }
    return (variance, maxTile)
  }

  private func exposureStats(_ px: [UInt8]) -> (mean: Double, dark: Double, bright: Double) {
    guard !px.isEmpty else { return (0, 0, 0) }
    var total = 0.0
    var dark = 0.0
    var bright = 0.0
    for value in px {
      total += Double(value)
      if value <= 8 { dark += 1 }
      if value >= 247 { bright += 1 }
    }
    let n = Double(px.count)
    return (total / n / 255.0, dark / n, bright / n)
  }

  /// 64-bit difference hash from a 9x8 grayscale thumbnail, as 16 hex characters.
  private func differenceHash(_ px: [UInt8]) -> String {
    var hash: UInt64 = 0
    var bit: UInt64 = 0
    for row in 0..<8 {
      for col in 0..<8 {
        if px[row * 9 + col] > px[row * 9 + col + 1] {
          hash |= (1 << bit)
        }
        bit += 1
      }
    }
    return String(format: "%016llx", hash)
  }

  // MARK: - Feature print distances

  private func printsDirectory() -> URL? {
    guard let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else {
      return nil
    }
    let dir = caches.appendingPathComponent("flick-featureprints", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir
  }

  private func printURL(_ id: String) -> URL? {
    let safe = id.replacingOccurrences(of: "/", with: "_")
    return printsDirectory()?.appendingPathComponent("\(safe).fp")
  }

  private func loadPrint(_ id: String) -> VNFeaturePrintObservation? {
    guard let url = printURL(id), let data = try? Data(contentsOf: url) else {
      return nil
    }
    return try? NSKeyedUnarchiver.unarchivedObject(ofClass: VNFeaturePrintObservation.self, from: data)
  }

  private func distances(_ pairs: [[String]]) -> [[String: Any]] {
    var cache: [String: VNFeaturePrintObservation] = [:]
    func printFor(_ id: String) -> VNFeaturePrintObservation? {
      if let hit = cache[id] { return hit }
      let loaded = loadPrint(id)
      if let loaded { cache[id] = loaded }
      return loaded
    }

    return pairs.compactMap { pair -> [String: Any]? in
      guard pair.count == 2 else { return nil }
      var row: [String: Any] = ["a": pair[0], "b": pair[1]]
      guard let first = printFor(pair[0]), let second = printFor(pair[1]) else {
        return row
      }
      var distance: Float = 0
      do {
        try first.computeDistance(&distance, to: second)
        row["distance"] = Double(distance)
      } catch {
        // Prints from different Vision revisions cannot be compared.
      }
      return row
    }
  }

  // MARK: - Exact content hashes

  private func hashOriginals(_ ids: [String]) -> [[String: Any]] {
    let assets = fetchAssets(ids)
    return ids.map { id -> [String: Any] in
      autoreleasepool { () -> [String: Any] in
        guard let asset = assets[id] else {
          return ["id": id, "status": "missing"]
        }
        let resources = PHAssetResource.assetResources(for: asset)
        guard let resource = resources.first(where: { $0.type == .photo || $0.type == .video }) ?? resources.first else {
          return ["id": id, "status": "unavailable"]
        }

        let options = PHAssetResourceRequestOptions()
        options.isNetworkAccessAllowed = false
        var hasher = SHA256()
        var failed = false
        let done = DispatchSemaphore(value: 0)
        PHAssetResourceManager.default().requestData(
          for: resource,
          options: options,
          dataReceivedHandler: { data in
            hasher.update(data: data)
          },
          completionHandler: { error in
            failed = error != nil
            done.signal()
          }
        )
        done.wait()

        if failed {
          return ["id": id, "status": "unavailable"]
        }
        let digest = hasher.finalize().map { String(format: "%02x", $0) }.joined()
        return ["id": id, "status": "ok", "hash": digest]
      }
    }
  }

  // MARK: - Text recognition

  private func recognizeText(_ ids: [String]) -> [[String: Any]] {
    let assets = fetchAssets(ids)
    return ids.map { id -> [String: Any] in
      autoreleasepool { () -> [String: Any] in
        guard let asset = assets[id] else {
          return ["id": id, "status": "missing"]
        }
        guard let image = loadImage(asset, maxSide: 1600) else {
          return ["id": id, "status": "unavailable"]
        }
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        do {
          try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
          let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
          return ["id": id, "status": "ok", "text": lines.joined(separator: "\n")]
        } catch {
          return ["id": id, "status": "failed"]
        }
      }
    }
  }

  // MARK: - Sharing several originals at once

  private func shareDirectory() -> URL? {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("flick-share-\(UUID().uuidString)", isDirectory: true)
    do {
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      return dir
    } catch {
      return nil
    }
  }

  /// Writes each asset's current (edited) image or video to a temp file. Live Photo motion is
  /// left out: the still is what people mean when they share a photo.
  private func exportOriginal(_ asset: PHAsset, index: Int, into dir: URL) -> URL? {
    let resources = PHAssetResource.assetResources(for: asset)
    let preferred = resources.first(where: { $0.type == .fullSizePhoto || $0.type == .fullSizeVideo })
      ?? resources.first(where: { $0.type == .photo || $0.type == .video })
      ?? resources.first
    guard let resource = preferred else { return nil }
    // Edited photos all export as "FullSizeRender.jpg", so each file gets its own subfolder
    // to keep the original name without one export overwriting another.
    let name = resource.originalFilename.isEmpty ? "\(UUID().uuidString)" : resource.originalFilename
    let folder = dir.appendingPathComponent("\(index)", isDirectory: true)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let url = folder.appendingPathComponent(name)

    let options = PHAssetResourceRequestOptions()
    options.isNetworkAccessAllowed = false
    var failed = false
    let done = DispatchSemaphore(value: 0)
    PHAssetResourceManager.default().writeData(for: resource, toFile: url, options: options) { error in
      failed = error != nil
      done.signal()
    }
    done.wait()
    return failed ? nil : url
  }

  private func shareAssets(_ ids: [String], promise: Promise) {
    let assets = fetchAssets(ids)
    guard let dir = shareDirectory() else {
      promise.resolve(["shared": 0, "failedIds": ids])
      return
    }
    var urls: [URL] = []
    var failedIds: [String] = []
    for (index, id) in ids.enumerated() {
      guard let asset = assets[id], let url = exportOriginal(asset, index: index, into: dir) else {
        failedIds.append(id)
        continue
      }
      urls.append(url)
    }
    guard !urls.isEmpty else {
      try? FileManager.default.removeItem(at: dir)
      promise.resolve(["shared": 0, "failedIds": failedIds])
      return
    }

    DispatchQueue.main.async { [weak self] in
      guard let controller = self?.appContext?.utilities?.currentViewController() else {
        try? FileManager.default.removeItem(at: dir)
        promise.resolve(["shared": 0, "failedIds": ids])
        return
      }
      let sheet = UIActivityViewController(activityItems: urls, applicationActivities: nil)
      var settled = false
      sheet.completionWithItemsHandler = { _, _, _, _ in
        // UIKit can call this more than once (e.g. an activity's own dialog is cancelled), so the
        // promise is settled and the temp copies removed exactly once.
        guard !settled else { return }
        settled = true
        DispatchQueue.global(qos: .utility).async {
          try? FileManager.default.removeItem(at: dir)
        }
        promise.resolve(["shared": urls.count, "failedIds": failedIds])
      }
      if let popover = sheet.popoverPresentationController {
        popover.sourceView = controller.view
        popover.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.maxY - 80, width: 1, height: 1)
      }
      controller.present(sheet, animated: true)
    }
  }
}

/// Dismisses the App Store sheet when the person taps Done.
private final class StoreSheetDelegate: NSObject, SKStoreProductViewControllerDelegate {
  private let onFinish: () -> Void

  init(onFinish: @escaping () -> Void) {
    self.onFinish = onFinish
  }

  func productViewControllerDidFinish(_ viewController: SKStoreProductViewController) {
    viewController.presentingViewController?.dismiss(animated: true)
    onFinish()
  }
}
