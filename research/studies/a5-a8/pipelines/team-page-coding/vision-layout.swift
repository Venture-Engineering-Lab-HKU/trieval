#!/usr/bin/env swift

import AppKit
import Foundation
import Vision

guard CommandLine.arguments.count == 2 else {
    fputs("Usage: vision-layout.swift <image>\n", stderr)
    exit(2)
}

let imageURL = URL(fileURLWithPath: CommandLine.arguments[1])
guard let image = NSImage(contentsOf: imageURL),
      let data = image.tiffRepresentation,
      let bitmap = NSBitmapImageRep(data: data),
      let cgImage = bitmap.cgImage else {
    fputs("Unable to load image\n", stderr)
    exit(2)
}

let textRequest = VNRecognizeTextRequest()
textRequest.recognitionLevel = .accurate
textRequest.usesLanguageCorrection = true
textRequest.recognitionLanguages = ["en-US", "th-TH"]
textRequest.minimumTextHeight = 0.006

let faceRequest = VNDetectFaceRectanglesRequest()
let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
try handler.perform([textRequest, faceRequest])

func box(_ value: CGRect) -> [String: Double] {
    ["x": value.origin.x, "y": value.origin.y, "width": value.width, "height": value.height]
}

let texts: [[String: Any]] = (textRequest.results ?? []).compactMap { observation in
    guard let candidate = observation.topCandidates(1).first else { return nil }
    return [
        "text": candidate.string,
        "confidence": Double(candidate.confidence),
        "box": box(observation.boundingBox)
    ]
}
let faces: [[String: Any]] = (faceRequest.results ?? []).map { observation in
    ["confidence": Double(observation.confidence), "box": box(observation.boundingBox)]
}

let payload: [String: Any] = [
    "image": imageURL.lastPathComponent,
    "width": cgImage.width,
    "height": cgImage.height,
    "text": texts,
    "faces": faces
]
let output = try JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted, .sortedKeys])
FileHandle.standardOutput.write(output)
FileHandle.standardOutput.write(Data("\n".utf8))
