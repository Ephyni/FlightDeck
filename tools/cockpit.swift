// Renders the cockpit in cockpit.metal to img/panel-day.jpg, panel-lamp.jpg and panel-mask.png.
// CAMERA=seat renders img/seat-*, the view straight ahead from the pilot's seat used for landing.
// CAMERA=depth renders img/panel-depth.png: how far away things are in both views (red, green).
//   swiftc -O tools/cockpit.swift -o /tmp/cockpit && /tmp/cockpit tools/cockpit.metal img 1.8 220
import Metal
import CoreGraphics
import CoreText
import ImageIO
import UniformTypeIdentifiers
import Foundation
let a = CommandLine.arguments, out = a[2], scale = Double(a[3])!, passes = Int(a[4])!
// An optional fifth argument, left,top,width,height, renders just part of the view.
let part = a.count > 5 ? a[5].split(separator: ",").map { Double($0)! } : [-200, -400, 1600, 1300]
struct Camera { var x: Float, y: Float, z: Float, yaw: Float, cy: Float }
let doorView = Camera(x: -4.9, y: 0.25, z: 32.2, yaw: asin(0.527), cy: 250), seatView = Camera(x: 4.2, y: 13, z: 35, yaw: 0, cy: 45)
let mode = ProcessInfo.processInfo.environment["CAMERA"] ?? "door", camera = mode == "seat" ? seatView : doorView
let LEFT = part[0], TOP = part[1], WIDE = part[2], TALL = part[3]
let space = CGColorSpace(name: CGColorSpace.sRGB)!
func ctx(_ w: Int, _ h: Int) -> CGContext { CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)! }
func col(_ r: Double, _ g: Double, _ b: Double, _ al: Double = 1) -> CGColor { CGColor(srgbRed: r, green: g, blue: b, alpha: al) }
let white = col(0.90, 0.88, 0.80), ink = col(0.05, 0.05, 0.05)
func rad(_ d: Double) -> Double { d * .pi / 180 }
let c = ctx(4510, 2475); c.scaleBy(x: 110, y: 110); c.translateBy(x: 7, y: 17)  // inches, Y up
func text(_ s: String, _ x: Double, _ y: Double, _ size: Double, _ color: CGColor = white, _ g: CGContext? = nil, font: String = "HelveticaNeue-CondensedBold", rot: Double = 0) {
  let g = g ?? c, f = CTFontCreateWithName(font as CFString, 100, nil)
  let l = CTLineCreateWithAttributedString(NSAttributedString(string: s, attributes: [NSAttributedString.Key(kCTFontAttributeName as String): f, NSAttributedString.Key(kCTForegroundColorAttributeName as String): color]))
  let b = CTLineGetBoundsWithOptions(l, .useOpticalBounds), cap = CTFontGetCapHeight(f), k = size / 72
  g.saveGState(); g.translateBy(x: x, y: y); g.rotate(by: rot); g.scaleBy(x: k, y: k); g.textPosition = CGPoint(x: -b.width / 2, y: -cap / 2); CTLineDraw(l, g); g.restoreGState()
}
func rect(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ color: CGColor, _ r: Double = 0) { c.setFillColor(color); c.addPath(CGPath(roundedRect: CGRect(x: x, y: y, width: w, height: h), cornerWidth: min(r, w / 2), cornerHeight: min(r, h / 2), transform: nil)); c.fillPath() }
func disc(_ x: Double, _ y: Double, _ r: Double, _ color: CGColor) { c.setFillColor(color); c.fillEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r)) }
func line(_ x0: Double, _ y0: Double, _ x1: Double, _ y1: Double, _ w: Double, _ color: CGColor = white) { c.setStrokeColor(color); c.setLineWidth(w); c.move(to: CGPoint(x: x0, y: y0)); c.addLine(to: CGPoint(x: x1, y: y1)); c.strokePath() }
/// Angles run clockwise from the top, in degrees.
func tick(_ x: Double, _ y: Double, _ d: Double, _ r0: Double, _ r1: Double, _ w: Double, _ color: CGColor = white) { let t = rad(d); line(x + sin(t) * r0, y + cos(t) * r0, x + sin(t) * r1, y + cos(t) * r1, w, color) }
func arc(_ x: Double, _ y: Double, _ d0: Double, _ d1: Double, _ r: Double, _ w: Double, _ color: CGColor) { c.setStrokeColor(color); c.setLineWidth(w); c.addArc(center: CGPoint(x: x, y: y), radius: r, startAngle: rad(90 - d0), endAngle: rad(90 - d1), clockwise: true); c.strokePath() }
func on(_ x: Double, _ y: Double, _ d: Double, _ r: Double) -> (Double, Double) { (x + sin(rad(d)) * r, y + cos(rad(d)) * r) }
func interp(_ t: [(Double, Double)], _ v: Double) -> Double { var i = 1; while i < t.count - 1 && v > t[i].0 { i += 1 }; let p = t[i - 1], q = t[i]; return p.1 + (q.1 - p.1) * (v - p.0) / (q.0 - p.0) }
let face = col(0.075, 0.075, 0.075)
// Painted metal
rect(-7, -17, 41, 22.5, col(0.465, 0.455, 0.40))
srand48(4)
for _ in 0..<26000 { let v = drand48() > 0.5; rect(-7 + drand48() * 41, -11 + drand48() * 16.5, 0.012 + drand48() * 0.03, 0.012 + drand48() * 0.02, v ? col(1, 1, 0.9, 0.05) : col(0, 0, 0, 0.09)) }
for _ in 0..<130 { let x = -7 + drand48() * 40, y = -10 + drand48() * 14; line(x, y, x + (drand48() - 0.5) * 1.4, y + (drand48() - 0.5) * 0.7, 0.008 + drand48() * 0.012, col(0.85, 0.83, 0.75, 0.05 + drand48() * 0.14)) }
for x in [13.05, 20.05] { line(x, -10.3, x, 4.6, 0.035, col(0, 0, 0, 0.65)) }
// Airspeed
let sp: [(Double, Double)] = [(0, 0), (40, 32), (60, 69), (80, 108), (100, 147), (120, 183), (140, 223), (160, 268), (180, 291), (200, 316)]
for r in [(0.0, 0.25), (3.6, 0.25), (7.2, 0.25), (0, -3.6), (3.6, -3.6), (7.2, -3.6)] { disc(r.0, r.1, 1.56, face) }
do { let x = 0.0, y = 0.25
  arc(x, y, interp(sp, 48), interp(sp, 129), 1.34, 0.11, col(0.10, 0.50, 0.22)); arc(x, y, interp(sp, 129), interp(sp, 163), 1.34, 0.11, col(0.86, 0.74, 0.10)); arc(x, y, interp(sp, 40), interp(sp, 85), 1.225, 0.10, white); tick(x, y, interp(sp, 163), 1.16, 1.42, 0.05, col(0.85, 0.12, 0.08))
  for v in stride(from: 40.0, through: 200, by: 5) { tick(x, y, interp(sp, v), v.truncatingRemainder(dividingBy: 10) == 0 ? 1.14 : 1.26, 1.42, v.truncatingRemainder(dividingBy: 20) == 0 ? 0.035 : 0.02) }
  for v in stride(from: 40.0, through: 200, by: 20) { let p = on(x, y, interp(sp, v), 0.90); text(String(Int(v)), p.0, p.1, 0.23) }
  text("AIRSPEED", x, y + 0.42, 0.13); text("KNOTS", x, y - 0.42, 0.13) }
// Attitude indicator: outer ring only, the horizon moves
do { let x = 3.6, y = 0.25; for d in [-60.0, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60] { tick(x, y, d, 1.24, d.truncatingRemainder(dividingBy: 30) == 0 ? 1.46 : 1.38, d.truncatingRemainder(dividingBy: 30) == 0 ? 0.045 : 0.025) } }
// Altimeter
do { let x = 7.2, y = 0.25; for i in 0..<50 { tick(x, y, Double(i) * 7.2, i % 5 == 0 ? 1.20 : 1.30, 1.43, i % 5 == 0 ? 0.04 : 0.02) }; for i in 0..<10 { let p = on(x, y, Double(i) * 36, 1.0); text(String(i), p.0, p.1, 0.27) }
  text("ALT", x, y + 0.46, 0.13); text("100 FEET", x - 0.02, y + 0.28, 0.09); rect(x + 0.40, y - 0.10, 0.40, 0.2, col(0.02, 0.02, 0.02)); text("29.9", x + 0.60, y, 0.13) }
// Turn coordinator
do { let x = 0.0, y = -3.6; text("D.C. ELEC.", x, y + 1.15, 0.12); text("TURN COORDINATOR", x, y + 0.62, 0.135); for s in [-1.0, 1] { line(x + s * 1.12, y + 0.05, x + s * 1.36, y + 0.05, 0.06); line(x + s * 1.06, y - 0.36, x + s * 1.28, y - 0.45, 0.06) }
  text("L", x - 1.05, y - 0.62, 0.2); text("R", x + 1.05, y - 0.62, 0.2); rect(x - 0.72, y - 0.80, 1.44, 0.34, col(0.62, 0.60, 0.50), 0.17); disc(x, y - 0.64, 0.145, ink); line(x - 0.19, y - 0.82, x - 0.19, y - 0.44, 0.03, ink); line(x + 0.19, y - 0.82, x + 0.19, y - 0.44, 0.03, ink); text("2 MIN.", x, y - 0.98, 0.13); text("NO PITCH INFORMATION", x, y - 1.2, 0.085) }
// Vertical speed
let vs: [(Double, Double)] = [(-2000, 95), (-1500, 138), (-1000, 197), (-500, 237), (0, 270), (500, 303), (1000, 348), (1500, 400), (2000, 441)]
do { let x = 7.2, y = -3.6; for v in stride(from: -2000.0, through: 2000, by: 100) { let m = v.truncatingRemainder(dividingBy: 500) == 0; tick(x, y, interp(vs, v), m ? 1.16 : 1.3, 1.43, m ? 0.045 : 0.02) }
  for v in [-1500.0, -1000, -500, 0, 500, 1000, 1500, 1980] { let p = on(x, y, interp(vs, v), 0.95); text(String(Int((abs(v) / 100).rounded())), p.0, p.1, 0.22) }
  text("VERTICAL", x + 0.28, y + 0.40, 0.12); text("SPEED", x + 0.28, y + 0.25, 0.12); text("UP", x - 0.5, y + 0.42, 0.11); text("DN", x - 0.5, y - 0.42, 0.11); text("100 FT PER MIN", x + 0.25, y - 0.42, 0.085) }
// Course indicators, with their teal dials
for (n, y) in [0.2, -3.5].enumerated() { let x = 10.8; disc(x, y, 1.56, face); disc(x, y, 1.42, col(0.10, 0.36, 0.34)); disc(x, y, 0.94, col(0.13, 0.44, 0.41)); let turn = n == 0 ? 124.0 : 300
  for d in stride(from: 0.0, to: 360, by: 5) { tick(x, y, d + turn, d.truncatingRemainder(dividingBy: 10) == 0 ? 1.26 : 1.33, 1.41, 0.022) }
  for i in 0..<12 { let d = Double(i) * 30 + turn, p = on(x, y, d, 1.12); text(i == 0 ? "N" : i == 3 ? "E" : i == 6 ? "S" : i == 9 ? "W" : String(i * 3), p.0, p.1, 0.17, white, nil, rot: -rad(d)) }
  for i in -4...4 where i != 0 { disc(x + Double(i) * 0.17, y, 0.022, white) }
  line(x + (n == 0 ? 0.05 : -0.16), y - 0.78, x + (n == 0 ? 0.0 : -0.1), y + 0.8, 0.03); line(x - 0.8, y + (n == 0 ? 0.04 : 0.12), x + 0.8, y + (n == 0 ? 0.02 : 0.12), 0.03)
  c.setFillColor(col(0.95, 0.78, 0.15)); c.move(to: CGPoint(x: x, y: y + 1.16)); c.addLine(to: CGPoint(x: x - 0.09, y: y + 1.36)); c.addLine(to: CGPoint(x: x + 0.09, y: y + 1.36)); c.fillPath(); text(n == 0 ? "#1" : "#2", 12.75, y - 0.1, 0.16) }
// Engine gauges
for (x, y, n) in [(-3.0, -3.2, "FUEL"), (-3.0, -6.1, "OIL"), (-5.6, -3.2, "EGT"), (-5.6, -6.1, "AMPS")] { disc(x, y, 1.17, face)
  for s in [-1.0, 1] { arc(x, y, s > 0 ? 40 : 230, s > 0 ? 130 : 320, 0.92, 0.07, col(0.12, 0.5, 0.22)); for i in 0...6 { tick(x, y, (s > 0 ? 40 : 230) + Double(i) * 15, 0.80, 1.0, 0.03) }; let e = on(x, y, s > 0 ? 72 : 292, 0.78); line(x + s * 0.16, y, e.0, e.1, 0.045) }
  text(n, x, y + 0.62, 0.14); text("L", x - 0.5, y - 0.58, 0.14); text("R", x + 0.5, y - 0.58, 0.14) }
for x in [-2.9, -5.6] { disc(x, -0.45, 1.03, face) }
do { let x = -2.9, y = -0.45; rect(x - 0.62, y + 0.06, 1.24, 0.42, col(0.30, 0.33, 0.27), 0.05); text("12:04", x, y + 0.27, 0.3, ink); rect(x - 0.62, y - 0.44, 1.24, 0.38, col(0.30, 0.33, 0.27), 0.05); text("28.2 E", x, y - 0.25, 0.25, ink) }
do { let x = 6.2, y = -7.2; disc(x, y, 1.46, face); for i in 0...35 { tick(x, y, 230 + Double(i) * 7.6, i % 5 == 0 ? 1.1 : 1.22, 1.36, i % 5 == 0 ? 0.04 : 0.02) }; arc(x, y, 390, 436, 1.3, 0.08, col(0.12, 0.5, 0.22)); for i in 0...7 { let p = on(x, y, 230 + Double(i) * 38, 0.92); text(String(i * 5), p.0, p.1, 0.2) }; text("RPM", x, y + 0.4, 0.14); let e = on(x, y, 405, 1.1); line(x, y, e.0, e.1, 0.06) }
do { let x = 10.6, y = -7.1; disc(x, y, 1.15, face); for i in 0...10 { tick(x, y, 230 + Double(i) * 26, 0.85, 1.05, 0.03) }; text("SUCTION", x, y + 0.4, 0.13); let e = on(x, y, 342, 0.8); line(x, y, e.0, e.1, 0.05) }
// Plates and placards
let blk = col(0.13, 0.13, 0.13)
rect(-0.8, 2.2, 5.2, 0.92, blk); text("EPHYNI FERRERAS", 1.8, 2.66, 0.44); rect(5.4, 2.2, 3.6, 0.85, col(0.06, 0.06, 0.06)); rect(9.5, 2.1, 2.6, 0.85, blk); rect(10.55, 2.3, 0.5, 0.4, col(0.6, 0.58, 0.5), 0.04); text("NAV", 10.05, 2.5, 0.15); text("GPS", 11.55, 2.5, 0.15)
text("SMOKING PROHIBITED", 22.6, 2.6, 0.24); text("MAGNETIC COMPASS CORRECTION ON FILE", 24.9, 1.4, 0.13)
rect(28.6, -0.4, 0.62, 1.0, ink, 0.06); rect(28.72, -0.26, 0.38, 0.7, col(0.25, 0.25, 0.24), 0.04); rect(28.4, -1.55, 0.95, 0.62, col(0.78, 0.74, 0.66), 0.03); text("ELT", 28.87, -1.24, 0.2, col(0.6, 0.12, 0.08))
for (i, s) in ["ASSURE SEAT IS LOCKED IN POSITION", "PRIOR TO TAXI, TAKEOFF AND LANDING.", "KEEP FUEL SELECTOR ON BOTH."].enumerated() { text(s, 3.0, -5.95 - Double(i) * 0.24, 0.13) }
rect(-6, -9.95, 13.4, 2, blk); for (i, s) in ["XPDR", "NAV 1", "NAV 2", "ENC", "MFD", "ADF"].enumerated() { text(s, -4.65 + Double(i) * 1.35, -8.28, 0.17) }; text("AVIONICS BUS", 0.1, -9.55, 0.2); text("AUTO PILOT", 3.9, -8.2, 0.16); text("PITOT HEAT ON BELOW 40\u{00B0}F", 5.9, -9.55, 0.14)
// Radio faces
func unit(_ y0: Double, _ y1: Double, _ x: Double = 13.3, _ w: Double = 6.5) { rect(x, y0, w, y1 - y0, col(0.115, 0.115, 0.115)); rect(x + 0.06, y0 + 0.05, w - 0.12, y1 - y0 - 0.1, col(0.15, 0.15, 0.148), 0.06) }
unit(0.65, 2.2); unit(-3.55, 0.6); unit(-5.8, -3.6); unit(-7.92, -5.86); unit(-9.85, -7.98); unit(-2.6, -0.1, 20.7, 7.6); unit(-4.6, -2.6, 20.7, 7.6)
func glass(_ x: Double, _ y: Double, _ w: Double, _ h: Double) { c.setBlendMode(.copy); c.setFillColor(col(0.0, 0.0, 0.0, 0.3)); c.fill(CGRect(x: x, y: y, width: w, height: h)); c.setBlendMode(.normal) }
glass(14.45, 1.3, 4.15, 0.68); glass(14.1, -2.85, 4.2, 3.2); glass(13.75, -5.5, 5.0, 1.65); glass(14.0, -6.75, 4.7, 0.7); glass(13.75, -9.2, 4.65, 0.98); glass(21.2, -1.45, 6.6, 1.05)
for (i, s) in ["COM1", "COM2", "BOTH", "NAV", "MKR", "DME", "SPR"].enumerated() { text(s, 14.82 + Double(i) * 0.56, 1.21, 0.09) }
text("COM", 14.1, -6.98, 0.12); text("NAV", 16.3, -6.98, 0.12); text("PULL TEST", 19.05, -6.85, 0.09); text("AP", 18.95, -8.42, 0.14); text("COM 1", 23.1, -1.98, 0.17); text("VOL", 25.7, -1.98, 0.15); text("ANT   ADF   BFO", 24.5, -2.42, 0.09)
// Switch panel
rect(-7, -17, 21, 6.7, blk); rect(13.4, -17, 21, 6.7, blk); for _ in 0..<9000 { rect(-7 + drand48() * 41, -16 + drand48() * 5.7, 0.02, 0.02, drand48() > 0.5 ? col(1, 1, 1, 0.045) : col(0, 0, 0, 0.2)) }
text("MASTER", -2.0, -11.05, 0.30); text("ALT    BAT", -2.0, -13.98, 0.2); text("AVIONICS", 0.35, -11.05, 0.27); text("BUS 1   BUS 2", 0.35, -13.98, 0.18)
text("MAGNETOS", -4.7, -11.35, 0.25); for (s, d) in [("OFF", -80.0), ("R", -38.0), ("L", 0.0), ("BOTH", 40.0), ("START", 78.0)] { let p = on(-4.7, -12.7, d, 1.02); text(s, p.0, p.1, 0.15) }
for (i, s) in ["PUMP", "BCN", "LAND", "TAXI", "NAV", "STROBE", "PITOT"].enumerated() { let x = 2.3 + Double(i) * 1.02; text(s, x, -11.75, 0.2); text("OFF", x, -13.75, 0.16) }
line(3.0, -11.4, 8.0, -11.4, 0.02); text("LIGHTS", 5.4, -11.2, 0.18); text("RADIO LT", 11.2, -11.6, 0.16); text("PANEL LT", 11.2, -13.5, 0.16); text("THROTTLE", 16, -10.75, 0.18); text("MIXTURE", 20, -10.65, 0.18); text("ALT STATIC AIR", 11.9, -14.55, 0.13); text("CABIN HEAT", 25, -11.6, 0.17); text("CABIN AIR", 28, -11.6, 0.17)
// Logbook cover and resume page
let bk = ctx(1220, 1200); bk.setFillColor(col(0.29, 0.135, 0.075)); bk.fill(CGRect(x: 0, y: 0, width: 1220, height: 1200))
for _ in 0..<9000 { bk.setFillColor(drand48() > 0.5 ? col(1, 0.8, 0.6, 0.05) : col(0, 0, 0, 0.10)); bk.fill(CGRect(x: drand48() * 1220, y: drand48() * 1200, width: 3 + drand48() * 7, height: 3 + drand48() * 7)) }
let gold = col(0.88, 0.68, 0.34); bk.setStrokeColor(gold); bk.setLineWidth(7); bk.stroke(CGRect(x: 60, y: 60, width: 1100, height: 1080)); text("PILOT", 610, 1000, 150, gold, bk, font: "Georgia-Bold"); text("LOGBOOK", 610, 780, 150, gold, bk, font: "Georgia-Bold")
bk.setLineWidth(11); bk.strokeEllipse(in: CGRect(x: 580, y: 570, width: 60, height: 60)); for s in [-1.0, 1] { for i in 0..<3 { bk.move(to: CGPoint(x: 610 + s * 45, y: 612 - Double(i) * 18)); bk.addLine(to: CGPoint(x: 610 + s * (300 - Double(i) * 60), y: 630 - Double(i) * 26)); bk.strokePath() } }
let pg = ctx(1080, 1560); pg.setFillColor(col(0.90, 0.89, 0.86)); pg.fill(CGRect(x: 0, y: 0, width: 1080, height: 1560)); text("RESUME", 560, 1405, 165, col(0.10, 0.14, 0.20), pg, font: "HelveticaNeue-Bold"); pg.setFillColor(col(0.12, 0.33, 0.58)); pg.fill(CGRect(x: 80, y: 1270, width: 920, height: 16))
for i in 0..<20 where i % 6 != 5 { pg.setFillColor(col(0.35, 0.35, 0.36)); pg.fill(CGRect(x: 80, y: 1205 - Double(i) * 52, width: 620 + drand48() * 300, height: 15)) }

let dev = MTLCreateSystemDefaultDevice()!, q = dev.makeCommandQueue()!
let lib = try! dev.makeLibrary(source: String(contentsOfFile: a[1], encoding: .utf8), options: nil), pipe = try! dev.makeComputePipelineState(function: lib.makeFunction(name: "render")!)
func upload(_ g: CGContext) -> MTLTexture { let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm_srgb, width: g.width, height: g.height, mipmapped: true); d.usage = [.shaderRead]
  let t = dev.makeTexture(descriptor: d)!; t.replace(region: MTLRegionMake2D(0, 0, g.width, g.height), mipmapLevel: 0, withBytes: g.data!, bytesPerRow: g.width * 4); let b = q.makeCommandBuffer()!, e = b.makeBlitCommandEncoder()!; e.generateMipmaps(for: t); e.endEncoding(); b.commit(); b.waitUntilCompleted(); return t }
let tex = [upload(c), upload(bk), upload(pg)]
let w = Int(WIDE * scale), h = Int(TALL * scale)
func target() -> MTLTexture { let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba32Float, width: w, height: h, mipmapped: false); d.usage = [.shaderRead, .shaderWrite]; d.storageMode = .shared; return dev.makeTexture(descriptor: d)! }
let t = [target(), target(), target()], deep = [target(), target()]
struct Args { var w: UInt32, h: UInt32, pass: UInt32, y0: UInt32; var left: Float, top: Float, scale: Float, eye: Camera }
let band = 260, began = Date()
func render(_ camera: Camera, _ passes: Int, _ depth: MTLTexture) { for n in 0..<passes { for y in stride(from: 0, to: h, by: band) {
  var ar = Args(w: UInt32(w), h: UInt32(h), pass: UInt32(n), y0: UInt32(y), left: Float(LEFT), top: Float(TOP), scale: Float(scale), eye: camera)
  let b = q.makeCommandBuffer()!, e = b.makeComputeCommandEncoder()!; e.setComputePipelineState(pipe); for i in 0..<3 { e.setTexture(t[i], index: i); e.setTexture(tex[i], index: 3 + i) }; e.setTexture(depth, index: 6)
  e.setBytes(&ar, length: MemoryLayout<Args>.stride, index: 0); e.dispatchThreads(MTLSize(width: w, height: min(band, h - y), depth: 1), threadsPerThreadgroup: MTLSize(width: 8, height: 8, depth: 1)); e.endEncoding(); b.commit(); b.waitUntilCompleted()
  if let er = b.error { print("gpu", er); exit(1) } }; if n == 1 { print("per pass", Date().timeIntervalSince(began) / 2) } } }
func save(_ i: Int, _ name: String, _ f: (Float) -> Float) { var v = [Float](repeating: 0, count: w * h * 4); t[i].getBytes(&v, bytesPerRow: w * 16, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
  let g = ctx(w, h), p = g.data!.bindMemory(to: UInt8.self, capacity: w * h * 4); for k in 0..<w * h { for j in 0..<3 { p[k * 4 + j] = UInt8(max(0, min(255, f(v[k * 4 + j] / v[k * 4 + 3]) * 255 + 0.5))) }; p[k * 4 + 3] = 255 }
  let png = name.hasSuffix("png"), d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: out + "/" + name) as CFURL, (png ? UTType.png : UTType.jpeg).identifier as CFString, 1, nil)!; CGImageDestinationAddImage(d, g.makeImage()!, [kCGImageDestinationLossyCompressionQuality: 0.86] as CFDictionary); CGImageDestinationFinalize(d) }
let film: (Float) -> Float = { x in let y = x * 1.45, z = min(1, y * (1 + y / 6) / (1 + y * 0.72)); let g = pow(z, 1 / 2.2); return g * (0.55 + 0.45 * g * (3 - 2 * g)) * 1.06 }
if mode == "depth" {
  render(doorView, 1, deep[0]); render(seatView, 1, deep[1])
  var u = [Float](repeating: 0, count: w * h * 4), v = u
  for (i, k) in deep.enumerated() { k.getBytes(&u, bytesPerRow: w * 16, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0); for j in 0..<w * h { v[j * 4 + i] = u[j * 4] } }
  let g = ctx(w, h), p = g.data!.bindMemory(to: UInt8.self, capacity: w * h * 4)
  for k in 0..<w * h { for j in 0..<2 { let d = v[k * 4 + j]; p[k * 4 + j] = d > 0 ? UInt8(max(0, min(255, (1 / d - 1 / 60) / (1 / 12 - 1 / 60) * 255 + 0.5))) : 0 }; p[k * 4 + 2] = 0; p[k * 4 + 3] = 255 }
  let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: out + "/panel-depth.png") as CFURL, UTType.png.identifier as CFString, 1, nil)!; CGImageDestinationAddImage(d, g.makeImage()!, nil); CGImageDestinationFinalize(d)
} else {
  render(camera, passes, deep[0])
  let name = mode == "seat" ? "seat" : "panel"
  save(0, name + "-day.jpg", film); save(1, name + "-lamp.jpg") { film($0 * 5) }; save(2, name + "-mask.png") { $0 }
}
print("done", w, h, Date().timeIntervalSince(began))
