// Clears up the sky in a flight photo. Phones smooth away fine cloud detail at dusk, so this
// removes the noise, restores edge contrast and rebuilds the wispy detail along cloud edges.
// The ground is left as it was.
//   swiftc -O tools/sky.swift -o /tmp/sky && /tmp/sky original.heic published.jpg out.jpg width horizon [strength] [speck x,y,radius ...]
// The published copy supplies the ground; horizon is a fraction of the photo's height.
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers
let a = CommandLine.arguments, W = Int(a[4])!, horizon = Float(a[5])!, strength = a.count > 6 ? Float(a[6])! : 1
func load(_ path: String) -> CGImage {
  let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil)!
  return CGImageSourceCreateThumbnailAtIndex(s, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 5000] as CFDictionary)!
}
let photo = load(a[1]), kept = load(a[2]), H = Int((Double(W) * Double(photo.height) / Double(photo.width)).rounded())
func context() -> CGContext { let c = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!; c.interpolationQuality = .high; return c }
typealias Plane = [Float]
func planes(_ im: CGImage) -> [Plane] {
  let c = context(); c.draw(im, in: CGRect(x: 0, y: 0, width: W, height: H))
  let p = c.data!.bindMemory(to: UInt8.self, capacity: W * H * 4)
  return (0..<3).map { k in (0..<W * H).map { Float(p[$0 * 4 + k]) / 255 } }
}
func rows(_ n: Int, _ body: @escaping (Int) -> Void) { DispatchQueue.concurrentPerform(iterations: n, execute: body) }
func fill(_ n: Int, _ body: @escaping (Int) -> Float) -> Plane {
  var out = Plane(repeating: 0, count: n * W)
  out.withUnsafeMutableBufferPointer { b in let q = b.baseAddress!; rows(n) { y in for x in 0..<W { q[y * W + x] = body(y * W + x) } } }
  return out
}
/// Three box blurs, which come close to a Gaussian.
func blur(_ src: Plane, _ sigma: Float) -> Plane {
  let r = max(1, Int((sqrt(4 * sigma * sigma + 1) - 1) / 2 + 0.5)), n = Float(2 * r + 1)
  var p = src, q = src
  for _ in 0..<3 {
    p.withUnsafeBufferPointer { s in q.withUnsafeMutableBufferPointer { d in let s = s.baseAddress!, d = d.baseAddress!
      rows(H) { y in var t: Float = 0; for i in -r...r { t += s[y * W + min(max(i, 0), W - 1)] }
        for x in 0..<W { d[y * W + x] = t / n; t += s[y * W + min(x + r + 1, W - 1)] - s[y * W + max(x - r, 0)] } } } }
    q.withUnsafeBufferPointer { s in p.withUnsafeMutableBufferPointer { d in let s = s.baseAddress!, d = d.baseAddress!
      rows(W) { x in var t: Float = 0; for i in -r...r { t += s[min(max(i, 0), H - 1) * W + x] }
        for y in 0..<H { d[y * W + x] = t / n; t += s[min(y + r + 1, H - 1) * W + x] - s[max(y - r, 0) * W + x] } } } }
  }
  return p
}
func hash(_ x: Int, _ y: Int, _ s: Int) -> Float { var h = UInt32(truncatingIfNeeded: x &* 374761393 &+ y &* 668265263 &+ s &* 1274126177); h = (h ^ (h >> 13)) &* 1274126177; return Float((h ^ (h >> 16)) & 0xffff) / 65535 }
func noise(_ x: Float, _ y: Float, _ s: Int) -> Float {
  let i = Int(floor(x)), j = Int(floor(y)); var u = x - floor(x), v = y - floor(y)
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10)
  let p = hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u, q = hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u
  return (p * (1 - v) + q * v) * 2 - 1
}
func fractal(_ x: Float, _ y: Float, _ s: Int, _ octaves: Int) -> Float {
  var t: Float = 0, k: Float = 0.5, u = x, v = y
  for o in 0..<octaves { t += k * noise(u, v, s + o * 17); let n = u * 1.62 - v * 1.18; v = u * 1.18 + v * 1.62; u = n; k *= 0.5 }
  return t
}
let unit = Float(W) / 2400, Y0 = horizon * Float(H)
func smooth(_ v: Float, _ a: Float, _ b: Float) -> Float { let t = min(max((v - a) / (b - a), 0), 1); return t * t * (3 - 2 * t) }
var raw = planes(photo)
let ground = planes(kept)
// Specks on the windshield, given as x,y,radius, are filled from the sky around them
for speck in a.dropFirst(7) {
  let v = speck.split(separator: ",").map { Int($0)! }, r = v[2]
  for k in 0..<3 {
    let around = (0..<4).map { n -> Float in let (dx, dy) = [(-1, 0), (1, 0), (0, -1), (0, 1)][n]; var t: Float = 0
      for i in -4...4 { for j in -4...4 { t += raw[k][(v[1] + dy * (r + 6) + i) * W + v[0] + dx * (r + 6) + j] } }; return t / 81 }
    for y in -r...r { for x in -r...r where x * x + y * y <= r * r {
      let u = Float(x) / Float(r) * 0.5 + 0.5, w = Float(y) / Float(r) * 0.5 + 0.5
      let fresh = (around[0] * (1 - u) + around[1] * u + around[2] * (1 - w) + around[3] * w) / 2, e = smooth(sqrt(Float(x * x + y * y)) / Float(r), 0.6, 1), i = (v[1] + y) * W + v[0] + x
      raw[k][i] = fresh * (1 - e) + raw[k][i] * e } }
  }
}
let light = fill(H) { raw[0][$0] * 0.3 + raw[1][$0] * 0.59 + raw[2][$0] * 0.11 }
// 1. Noise: keep edges, smooth the speckle, using brightness as the guide
let g1 = blur(light, 5 * unit), g2 = blur(fill(H) { light[$0] * light[$0] }, 5 * unit)
let gain = blur(fill(H) { let v = max(g2[$0] - g1[$0] * g1[$0], 0); return v * v / (v * v + 0.00028 * 0.00028) }, 4 * unit)
let clean = raw.map { c -> Plane in let m = blur(c, 5 * unit); return fill(H) { m[$0] + (c[$0] - m[$0]) * gain[$0] } }
// 2. Wisps: bend the picture very slightly along fractal noise. Flat sky stays flat, and
//    soft cloud edges break up as real ones do. Clouds shrink towards the horizon.
func at(_ p: Plane, _ x: Float, _ y: Float) -> Float {
  let x = min(max(x, 0), Float(W - 2)), y = min(max(y, 0), Float(H - 2)), i = Int(x), j = Int(y), u = x - Float(i), v = y - Float(j), k = j * W + i
  return (p[k] * (1 - u) + p[k + 1] * u) * (1 - v) + (p[k + W] * (1 - u) + p[k + W + 1] * u) * v
}
var bx = Plane(repeating: 0, count: W * H), by = bx, body = bx
bx.withUnsafeMutableBufferPointer { bx in by.withUnsafeMutableBufferPointer { by in body.withUnsafeMutableBufferPointer { body in
  let bx = bx.baseAddress!, by = by.baseAddress!, body = body.baseAddress!
  rows(H) { y in
    let up = max(Y0 - Float(y), 1) / (Float(W) * 0.42), size = (0.22 + 0.78 * min(up, 1.3)) * unit
    for x in 0..<W {
      let u = Float(x) / size, v = Float(y) / size, i = y * W + x
      bx[i] = (fractal(u / 58, v / 34, 3, 5)) * 13 * size
      by[i] = (fractal(u / 58 + 40, v / 34 + 11, 71, 5)) * 9 * size
      body[i] = fractal(u / 46 + bx[i] * 0.02, v / 26, 131, 6)
    }
  }
} } }
let bent = clean.map { c in fill(H) { at(c, Float($0 % W) + bx[$0] * strength, Float($0 / W) + by[$0] * strength) } }
// 3. Edge contrast, from fine to broad, in brightness only so colors stay true
let L = fill(H) { bent[0][$0] * 0.3 + bent[1][$0] * 0.59 + bent[2][$0] * 0.11 }
let b1 = blur(L, 1.6 * unit), b2 = blur(L, 5 * unit), b3 = blur(L, 15 * unit), b4 = blur(L, 55 * unit)
let rough = blur(fill(H) { abs(b2[$0] - b3[$0]) }, 14 * unit)
var out = context(); let px = out.data!.bindMemory(to: UInt8.self, capacity: W * H * 4)
rows(H) { y in
  let sky = 1 - smooth(Float(y), Y0 - 26 * unit, Y0 - 6 * unit)
  for x in 0..<W {
    let i = y * W + x
    let edge = smooth(rough[i], 0.0025, 0.009) // sharpen cloud edges, not grain
    var add = ((L[i] - b1[i]) * 0.7 + (b1[i] - b2[i]) * 1.25) * edge + (b2[i] - b3[i]) * 0.8 * (0.3 + 0.7 * edge) + (b3[i] - b4[i]) * 0.24
    add = add / (1 + abs(add) * 5) // no halos
    // Texture inside the clouds, none in open sky
    add += body[i] * min(rough[i] * 2.2, 0.030) * strength
    let k = max(0.2, (L[i] + add) / max(L[i], 0.02))
    for c in 0..<3 {
      let v = bent[c][i] * k * sky + ground[c][i] * (1 - sky)
      px[i * 4 + c] = UInt8(min(max(v * 255 + hash(x, y, 7 + c), 0), 255))
    }
  }
}
let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[3]) as CFURL, UTType.jpeg.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(d, out.makeImage()!, [kCGImageDestinationLossyCompressionQuality: 0.84] as CFDictionary); CGImageDestinationFinalize(d)
print(a[3], W, H)
