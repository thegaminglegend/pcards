// Reads the text in a picture with the Mac's own text reader (Vision) and prints it as JSON:
// [{"t": text, "x": left, "y": top, "w": width, "h": height, "c": confidence}], positions as 0–1 of the picture.
// Built by `npm run build:ocr` into data/bin/ocr; the server runs it for the card scanner.
import Foundation
import ImageIO
import Vision

guard CommandLine.arguments.count > 1 else {
  FileHandle.standardError.write("usage: ocr <image>\n".data(using: .utf8)!)
  exit(2)
}
let url = URL(fileURLWithPath: CommandLine.arguments[1])
guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
  FileHandle.standardError.write("can't read the picture\n".data(using: .utf8)!)
  exit(1)
}
// Phone photos carry their rotation as a tag; Vision needs to be told.
let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
let tag = (props?[kCGImagePropertyOrientation] as? UInt32) ?? 1
let orientation = CGImagePropertyOrientation(rawValue: tag) ?? .up
guard let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { exit(1) }

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
request.minimumTextHeight = 0.004
try VNImageRequestHandler(cgImage: image, orientation: orientation).perform([request])

var out: [[String: Any]] = []
for obs in request.results ?? [] {
  guard let best = obs.topCandidates(1).first else { continue }
  let b = obs.boundingBox
  out.append(["t": best.string, "x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height, "c": best.confidence])
}
print(String(data: try JSONSerialization.data(withJSONObject: out), encoding: .utf8)!)
