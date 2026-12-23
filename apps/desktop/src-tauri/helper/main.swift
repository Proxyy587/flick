// flick-native: the macOS half of the wheel's system moves, as a small command the desktop app runs.
//   flick-native <command> '<json arguments>'   → {"ok": answer} or {"error": "a sentence"} on stdout. (stderr is left to macOS, which logs there.)
// It is a separate program (built by build.rs, bundled next to the app) so Flick itself still starts on older versions of macOS:
// anything newer is guarded with #available here. Only public API. Every message is written for the person using Flick.
import AppKit
import ApplicationServices
import AVFoundation
import Foundation
import NaturalLanguage
import Speech
import Translation
import Vision

struct Say: Error { let text: String; init(_ t: String) { text = t } }
let argv = CommandLine.arguments
let command = argv.count > 1 ? argv[1] : ""
let input = (argv.count > 2 ? (try? JSONSerialization.jsonObject(with: Data(argv[2].utf8))) as? [String: Any] : nil) ?? [:]
func str(_ k: String) throws -> String { guard let s = input[k] as? String else { throw Say("Missing \(k).") }; return s }
func reply(_ v: Any) -> Never {
  let d = (try? JSONSerialization.data(withJSONObject: ["ok": v], options: [.withoutEscapingSlashes])) ?? Data("{\"ok\":null}".utf8)
  FileHandle.standardOutput.write(d); exit(0)
}
func fail(_ e: Error) -> Never { FileHandle.standardOutput.write((try? JSONSerialization.data(withJSONObject: ["error": (e as? Say)?.text ?? e.localizedDescription])) ?? Data()); exit(1) }

// MARK: windows

enum Spot: String, CaseIterable { case left, right, top, bottom, thirdLeft = "third-left", thirdRight = "third-right", center, full }
/// Where a window goes inside the usable part of a screen. Pure, so `selftest` can check it. y grows downward.
func place(_ s: Spot, in r: CGRect, size: CGSize) -> CGRect {
  let w = r.width, h = r.height
  switch s {
  case .left: return CGRect(x: r.minX, y: r.minY, width: (w / 2).rounded(), height: h)
  case .right: let l = (w / 2).rounded(); return CGRect(x: r.minX + l, y: r.minY, width: w - l, height: h)
  case .top: return CGRect(x: r.minX, y: r.minY, width: w, height: (h / 2).rounded())
  case .bottom: let t = (h / 2).rounded(); return CGRect(x: r.minX, y: r.minY + t, width: w, height: h - t)
  case .thirdLeft: return CGRect(x: r.minX, y: r.minY, width: (w / 3).rounded(), height: h)
  case .thirdRight: let t = (w / 3).rounded(); return CGRect(x: r.maxX - t, y: r.minY, width: t, height: h)
  case .center: let cw = min(size.width, w), ch = min(size.height, h); return CGRect(x: (r.minX + (w - cw) / 2).rounded(), y: (r.minY + (h - ch) / 2).rounded(), width: cw, height: ch)
  case .full: return r
  }
}
/// The usable part of the screen a window is mostly on, in the top-left coordinates Accessibility uses.
func visibleArea(around win: CGRect) -> CGRect {
  let h = NSScreen.screens.first?.frame.height ?? 0
  let flip = { (r: CGRect) in CGRect(x: r.minX, y: h - r.maxY, width: r.width, height: r.height) }
  let best = NSScreen.screens.max { a, b in let x = flip(a.frame).intersection(win), y = flip(b.frame).intersection(win); return x.width * x.height < y.width * y.height } ?? NSScreen.main
  return best.map { flip($0.visibleFrame) } ?? win
}
func moveWindow() throws {
  guard let spot = Spot(rawValue: try str("spot")), let pid = input["pid"] as? Int, pid > 0 else { throw Say("Click a window first, then open the wheel.") }
  guard AXIsProcessTrusted() else { throw Say("Allow Flick under Privacy & Security > Accessibility so it can move windows.") }
  let app = AXUIElementCreateApplication(pid_t(pid)); AXUIElementSetMessagingTimeout(app, 2)
  var found: CFTypeRef?
  for key in [kAXFocusedWindowAttribute, kAXMainWindowAttribute] where found == nil { AXUIElementCopyAttributeValue(app, key as CFString, &found) }
  guard let f = found, CFGetTypeID(f) == AXUIElementGetTypeID() else { throw Say("That app has no open window to move.") }
  let win = f as! AXUIElement
  func get<T: BitwiseCopyable>(_ key: String, _ type: AXValueType, _ zero: T) -> T { var v: CFTypeRef?, out = zero; if AXUIElementCopyAttributeValue(win, key as CFString, &v) == .success, let v, CFGetTypeID(v) == AXValueGetTypeID() { AXValueGetValue(v as! AXValue, type, &out) }; return out }
  let full = "AXFullScreen" as CFString; var fs: CFTypeRef?
  if AXUIElementCopyAttributeValue(win, full, &fs) == .success, (fs as? Bool) == true { throw Say("Leave full screen first, then move the window.") }
  var pos = get(kAXPositionAttribute, .cgPoint, CGPoint.zero), size = get(kAXSizeAttribute, .cgSize, CGSize.zero)
  let to = place(spot, in: visibleArea(around: CGRect(origin: pos, size: size)), size: size); pos = to.origin; size = to.size
  // Some apps animate their own resizing when this is on, and then land in the wrong place.
  let fancy = "AXEnhancedUserInterface" as CFString; var was: CFTypeRef?; AXUIElementCopyAttributeValue(app, fancy, &was); let on = (was as? Bool) == true
  if on { AXUIElementSetAttributeValue(app, fancy, kCFBooleanFalse) }
  // Size, move, size again: the first resize may be clipped by the screen edge the window is still at.
  let p = AXValueCreate(.cgPoint, &pos)!, z = AXValueCreate(.cgSize, &size)!
  AXUIElementSetAttributeValue(win, kAXSizeAttribute as CFString, z)
  let moved = AXUIElementSetAttributeValue(win, kAXPositionAttribute as CFString, p)
  AXUIElementSetAttributeValue(win, kAXSizeAttribute as CFString, z)
  if on { AXUIElementSetAttributeValue(app, fancy, kCFBooleanTrue) }
  NSRunningApplication(processIdentifier: pid_t(pid))?.activate()
  if moved != .success { throw Say("That app doesn’t let other apps move its windows.") }
  reply(NSNull())
}

/// Presses Finder's own "show hidden files" keys, so no window closes and no copy is interrupted.
func toggleHidden() throws {
  guard AXIsProcessTrusted() else { throw Say("Allow Flick under Privacy & Security > Accessibility so it can press Finder’s own keys.") }
  guard let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first else { throw Say("Finder isn’t running.") }
  finder.activate(); usleep(250_000)
  let src = CGEventSource(stateID: .combinedSessionState)
  for down in [true, false] { let e = CGEvent(keyboardEventSource: src, virtualKey: 47, keyDown: down); e?.flags = [.maskCommand, .maskShift]; e?.postToPid(finder.processIdentifier) }
  usleep(50_000); reply(NSNull())
}

// MARK: capture

func needScreen() throws {
  if CGPreflightScreenCaptureAccess() { return }
  CGRequestScreenCaptureAccess()
  throw Say("Allow Flick under Privacy & Security > Screen Recording, then open Flick again. macOS needs that before any app can take a picture of the screen.")
}
/// Lets the person drag out an area (or press Space for a window). Empty answer when they press Esc.
func snap(_ path: String) throws -> Bool {
  try needScreen()
  let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture"); p.arguments = ["-i", "-o", path]; try p.run(); p.waitUntilExit()
  return FileManager.default.fileExists(atPath: path)
}
func readText(_ path: String) throws -> String {
  guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { throw Say("That picture could not be read.") }
  let r = VNRecognizeTextRequest(); r.recognitionLevel = .accurate; r.usesLanguageCorrection = true
  if #available(macOS 13.0, *) { r.automaticallyDetectsLanguage = true }
  try VNImageRequestHandler(cgImage: cg).perform([r])
  return (r.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
}
func pickColour() {
  let app = NSApplication.shared; app.setActivationPolicy(.accessory)
  let sampler = NSColorSampler()
  DispatchQueue.main.async {
    sampler.show { c in
      guard let c = c?.usingColorSpace(.sRGB) else { reply(NSNull()) }
      let b = { (v: CGFloat) in Int((v * 255).rounded()) }
      reply(String(format: "#%02X%02X%02X", b(c.redComponent), b(c.greenComponent), b(c.blueComponent)))
    }
  }
  app.run()
}

// MARK: clean screen

final class Curtain: NSWindow { override var canBecomeKey: Bool { true } }
final class CleanView: NSView {
  var label: NSTextField?, held: Timer?
  override var acceptsFirstResponder: Bool { true }
  override func keyDown(with e: NSEvent) { if e.keyCode == 53, held == nil { held = Timer.scheduledTimer(withTimeInterval: 1, repeats: false) { _ in reply(NSNull()) } } }
  override func keyUp(with e: NSEvent) { if e.keyCode == 53 { held?.invalidate(); held = nil } }
  override func performKeyEquivalent(with e: NSEvent) -> Bool { true }
}
/// Every screen goes black and keys do nothing, so you can wipe the screen and keyboard. Hold Esc to come back; it also ends by itself after three minutes.
func cleanScreen() {
  let app = NSApplication.shared; app.setActivationPolicy(.accessory)
  var keep: [NSWindow] = []
  for (i, s) in NSScreen.screens.enumerated() {
    let w = Curtain(contentRect: s.frame, styleMask: .borderless, backing: .buffered, defer: false)
    w.backgroundColor = .black; w.level = .screenSaver; w.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
    let v = CleanView(frame: NSRect(origin: .zero, size: s.frame.size)); w.contentView = v
    if i == 0 {
      let t = NSTextField(labelWithString: "Wipe away. Hold Esc for a second when you’re done."); t.font = .systemFont(ofSize: 17); t.textColor = NSColor(white: 1, alpha: 0.55); t.sizeToFit()
      t.setFrameOrigin(NSPoint(x: (s.frame.width - t.frame.width) / 2, y: s.frame.height / 2)); v.addSubview(t)
      DispatchQueue.main.asyncAfter(deadline: .now() + 4) { NSAnimationContext.runAnimationGroup { $0.duration = 1.2; t.animator().alphaValue = 0.12 } }
    }
    w.setFrame(s.frame, display: true); w.orderFrontRegardless(); keep.append(w)
  }
  app.activate(ignoringOtherApps: true); keep.first?.makeKeyAndOrderFront(nil); keep.first?.makeFirstResponder(keep.first?.contentView)
  NSCursor.hide(); app.presentationOptions = [.hideDock, .hideMenuBar, .disableProcessSwitching]
  DispatchQueue.main.asyncAfter(deadline: .now() + 180) { reply(NSNull()) }
  withExtendedLifetime(keep) { app.run() }
}

// MARK: apps and disks

func quitAll() {
  let keep: Set<String> = Set([input["keep"] as? String ?? "", "com.apple.finder"]); var n = 0
  for a in NSWorkspace.shared.runningApplications where a.activationPolicy == .regular && !keep.contains(a.bundleIdentifier ?? "") && a.processIdentifier != getppid() { if a.terminate() { n += 1 } }
  reply(n)
}
func ejectAll() {
  let keys: [URLResourceKey] = [.volumeIsEjectableKey, .volumeIsRemovableKey, .volumeIsLocalKey, .volumeIsRootFileSystemKey, .volumeNameKey]
  var ok: [String] = [], bad: [String] = []
  for u in FileManager.default.mountedVolumeURLs(includingResourceValuesForKeys: keys, options: [.skipHiddenVolumes]) ?? [] {
    guard let v = try? u.resourceValues(forKeys: Set(keys)), v.volumeIsLocal == true, v.volumeIsRootFileSystem != true, v.volumeIsEjectable == true || v.volumeIsRemovable == true else { continue }
    let name = v.volumeName ?? u.lastPathComponent
    do { try NSWorkspace.shared.unmountAndEjectDevice(at: u); ok.append(name) } catch { if FileManager.default.fileExists(atPath: u.path) { bad.append(name) } else { ok.append(name) } }
  }
  reply(["ejected": ok, "busy": bad])
}
func trash() {
  var bad: [String] = []; var n = 0
  for p in input["paths"] as? [String] ?? [] { do { try FileManager.default.trashItem(at: URL(fileURLWithPath: p), resultingItemURL: nil); n += 1 } catch { bad.append(p) } }
  reply(["moved": n, "failed": bad])
}
func apps() {
  let fm = FileManager.default; var out: [[String: Any]] = []
  let running = Set(NSWorkspace.shared.runningApplications.compactMap { $0.bundleURL?.resolvingSymlinksInPath().path })
  for dir in ["/Applications", NSHomeDirectory() + "/Applications"] {
    for name in (try? fm.contentsOfDirectory(atPath: dir)) ?? [] where name.hasSuffix(".app") {
      let path = dir + "/" + name, id = Bundle(path: path)?.bundleIdentifier ?? ""
      if id.hasPrefix("com.apple.") || id == (input["keep"] as? String ?? "-") { continue }
      out.append(["name": String(name.dropLast(4)), "path": path, "id": id, "running": running.contains(URL(fileURLWithPath: path).resolvingSymlinksInPath().path), "quarantined": getxattr(path, "com.apple.quarantine", nil, 0, 0, 0) > 0])
    }
  }
  reply(out.sorted { ($0["name"] as! String).localizedCaseInsensitiveCompare($1["name"] as! String) == .orderedAscending })
}

// MARK: words, done on this Mac

func audioFile(_ path: String) async throws -> (AVAudioFile, URL?) {
  let url = URL(fileURLWithPath: path)
  if let f = try? AVAudioFile(forReading: url) { return (f, nil) }
  // A video, or a container AVAudioFile cannot open: pull the sound out first.
  let asset = AVURLAsset(url: url), tmp = FileManager.default.temporaryDirectory.appendingPathComponent("flick-\(UUID().uuidString).m4a")
  guard let ex = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else { throw Say("macOS can’t open the sound in this file. Convert it to MP3 or MP4 in Flick first.") }
  ex.outputURL = tmp; ex.outputFileType = .m4a; await ex.export()
  guard let f = try? AVAudioFile(forReading: tmp) else { throw Say("macOS can’t open the sound in this file. Convert it to MP3 or MP4 in Flick first.") }
  return (f, tmp)
}
func oldLanguages() -> [String] { SFSpeechRecognizer.supportedLocales().filter { SFSpeechRecognizer(locale: $0)?.supportsOnDeviceRecognition == true }.map { $0.identifier.replacingOccurrences(of: "_", with: "-") } }
func transcribeLanguages() async -> [String] {
  var all = Set<String>()
  if #available(macOS 26.0, *) { for l in await SpeechTranscriber.installedLocales { all.insert(l.identifier.replacingOccurrences(of: "_", with: "-")) } }
  for l in oldLanguages() { all.insert(l) }
  return all.sorted()
}
func transcribe() async throws -> String {
  let lang = try str("lang"), (file, tmp) = try await audioFile(try str("path")); defer { if let tmp { try? FileManager.default.removeItem(at: tmp) } }
  if #available(macOS 26.0, *), let loc = await SpeechTranscriber.installedLocales.first(where: { $0.identifier.replacingOccurrences(of: "_", with: "-") == lang }) {
    let t = SpeechTranscriber(locale: loc, preset: .transcription), an = SpeechAnalyzer(modules: [t])
    async let text: String = { var s = ""; for try await r in t.results where r.isFinal { s += String(r.text.characters) }; return s }()
    if let end = try await an.analyzeSequence(from: file) { try await an.finalizeAndFinish(through: end) } else { await an.cancelAndFinishNow() }
    let out = try await text.trimmingCharacters(in: .whitespacesAndNewlines); if out.isEmpty { throw Say("No speech was found in this file.") }; return out
  }
  let ok = await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) } }
  guard ok else { throw Say("Allow Flick under Privacy & Security > Speech Recognition to turn speech into text.") }
  guard let rec = SFSpeechRecognizer(locale: Locale(identifier: lang)), rec.supportsOnDeviceRecognition else { throw Say("That language isn’t installed for on-device speech.") }
  let req = SFSpeechURLRecognitionRequest(url: file.url); req.requiresOnDeviceRecognition = true; req.shouldReportPartialResults = true
  if #available(macOS 13.0, *) { req.addsPunctuation = true }
  let out: String = try await withCheckedThrowingContinuation { c in
    // After a pause the recogniser may start a fresh result: keep what it had, or a long recording comes back as its last sentence.
    var done = "", now = "", ended = false
    rec.recognitionTask(with: req) { r, e in
      if ended { return }
      if let r { let s = r.bestTranscription.formattedString; if s.count < now.count / 2, !now.hasPrefix(s) { done += now + " " }; now = s; if r.isFinal { ended = true; c.resume(returning: done + now) } }
      else if let e { ended = true; if (done + now).isEmpty { c.resume(throwing: e) } else { c.resume(returning: done + now) } }
    }
  }
  if out.isEmpty { throw Say("No speech was found in this file.") }; return out
}
func translateLanguages() async -> [String] {
  if #available(macOS 26.0, *) { return Array(Set(await LanguageAvailability().supportedLanguages.map { $0.minimalIdentifier })).sorted() }
  return []
}
func translate() async throws -> [String: String] {
  guard #available(macOS 26.0, *) else { throw Say("Translating needs macOS 26 or newer.") }
  let text = try str("text"), to = Locale.Language(identifier: try str("to"))
  let g = NLLanguageRecognizer(); g.processString(String(text.prefix(4000)))
  guard let from = g.dominantLanguage.map({ Locale.Language(identifier: $0.rawValue) }) else { throw Say("Flick couldn’t tell what language this is. Try a longer piece of text.") }
  if from.languageCode == to.languageCode, from.script == to.script { throw Say("This text is already in that language.") }
  switch await LanguageAvailability().status(from: from, to: to) {
  case .installed: break
  case .supported: throw Say("macOS needs to download this language once. Open System Settings > General > Language & Region > Translation Languages, download it, then try again.")
  default: throw Say("macOS can’t translate between these two languages.")
  }
  let s = TranslationSession(installedSource: from, target: to); var out: [String] = []
  // Line by line, so paragraphs stay where they were.
  let lines = text.components(separatedBy: "\n"), reqs = lines.enumerated().filter { !$0.element.trimmingCharacters(in: .whitespaces).isEmpty }.map { TranslationSession.Request(sourceText: $0.element, clientIdentifier: String($0.offset)) }
  out = lines; for r in try await s.translations(from: reqs) { if let i = r.clientIdentifier.flatMap(Int.init) { out[i] = r.targetText } }
  return ["text": out.joined(separator: "\n"), "from": from.minimalIdentifier]
}

func selftest() throws {
  let r = CGRect(x: 100, y: 25, width: 1441, height: 875), z = CGSize(width: 600, height: 400)
  for s in Spot.allCases { let q = place(s, in: r, size: z); if !r.contains(q) { throw Say("\(s) leaves the screen: \(q)") } }
  let l = place(.left, in: r, size: z), rr = place(.right, in: r, size: z); if l.maxX != rr.minX || rr.maxX != r.maxX { throw Say("halves leave a gap") }
  let big = place(.center, in: r, size: CGSize(width: 9000, height: 9000)); if big != r { throw Say("centre does not fit a big window") }
  reply("ok")
}

setvbuf(stdout, nil, _IONBF, 0)
do {
  switch command {
  case "move": try moveWindow()
  case "hidden-files": try toggleHidden()
  case "snap": reply(try snap(try str("path")))
  case "snap-text": let p = try str("path"); defer { try? FileManager.default.removeItem(atPath: p) }; let got = try snap(p); let t = got ? try readText(p) : nil; try? FileManager.default.removeItem(atPath: p); reply(t.map { $0 as Any } ?? NSNull())
  case "read-text": reply(try readText(try str("path")))
  case "colour": pickColour()
  case "clean-screen": cleanScreen()
  case "quit-all": quitAll()
  case "eject": ejectAll()
  case "trash": trash()
  case "apps": apps()
  case "running": reply(NSWorkspace.shared.runningApplications.flatMap { [$0.bundleIdentifier, $0.localizedName].compactMap { $0 } })
  case "selftest": try selftest()
  case "transcribe-languages", "transcribe", "translate-languages", "translate":
    Task { do { switch command { case "transcribe-languages": reply(await transcribeLanguages()); case "transcribe": reply(try await transcribe()); case "translate-languages": reply(await translateLanguages()); default: reply(try await translate()) } } catch { fail(error) } }
    RunLoop.main.run()
  default: throw Say("Unknown command.")
  }
} catch { fail(error) }
