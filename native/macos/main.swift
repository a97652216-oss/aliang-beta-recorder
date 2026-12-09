import AppKit
import AVFoundation
import CoreGraphics
import Foundation
import ScreenCaptureKit
import Vision
import CoreImage

// All tracks and events use the host clock, including the same removed pause intervals.
final class RecordingClock: @unchecked Sendable {
    let startTime = CMClockGetTime(CMClockGetHostTimeClock())
    private let lock = NSLock()
    private var pausedAt: CMTime?
    private var removed: CMTime = .zero
    private var pauses: [(CMTime, CMTime)] = []

    func setPaused(_ paused: Bool) {
        lock.lock(); defer { lock.unlock() }
        let now = CMClockGetTime(CMClockGetHostTimeClock())
        if paused && pausedAt == nil { pausedAt = now }
        if !paused, let at = pausedAt {
            pauses.append((at, now))
            removed = CMTimeAdd(removed, CMTimeSubtract(now, at))
            pausedAt = nil
        }
    }

    func relative(_ hostTime: CMTime) -> CMTime? {
        lock.lock(); defer { lock.unlock() }
        if let pausedAt, CMTimeCompare(hostTime, pausedAt) >= 0 { return nil }
        var offset: CMTime = .zero
        for (start, end) in pauses {
            if CMTimeCompare(hostTime, start) >= 0 && CMTimeCompare(hostTime, end) < 0 { return nil }
            if CMTimeCompare(hostTime, end) >= 0 { offset = CMTimeAdd(offset, CMTimeSubtract(end, start)) }
        }
        let time = CMTimeSubtract(CMTimeSubtract(hostTime, startTime), offset)
        return time.isValid && time.seconds >= 0 ? time : nil
    }

    var elapsedMs: Int {
        lock.lock(); defer { lock.unlock() }
        return max(0, Int(CMTimeSubtract(CMTimeSubtract(pausedAt ?? CMClockGetTime(CMClockGetHostTimeClock()), startTime), removed).seconds * 1000))
    }

    func retime(_ sample: CMSampleBuffer, sourceClock: CMClock? = nil) -> CMSampleBuffer? {
        let pts = CMSampleBufferGetPresentationTimeStamp(sample)
        let hostPTS = sourceClock.map { CMSyncConvertTime(pts, from: $0, to: CMClockGetHostTimeClock()) } ?? pts
        guard let relativePTS = relative(hostPTS) else { return nil }
        let offset = CMTimeSubtract(pts, relativePTS)
        var count = 0
        guard CMSampleBufferGetSampleTimingInfoArray(sample, entryCount: 0, arrayToFill: nil, entriesNeededOut: &count) == noErr else { return nil }
        var timings = Array(repeating: CMSampleTimingInfo(), count: count)
        guard CMSampleBufferGetSampleTimingInfoArray(sample, entryCount: count, arrayToFill: &timings, entriesNeededOut: &count) == noErr else { return nil }
        for i in timings.indices {
            timings[i].presentationTimeStamp = CMTimeSubtract(timings[i].presentationTimeStamp, offset)
            if timings[i].decodeTimeStamp.isValid { timings[i].decodeTimeStamp = CMTimeSubtract(timings[i].decodeTimeStamp, offset) }
        }
        var copy: CMSampleBuffer?
        guard CMSampleBufferCreateCopyWithNewTiming(allocator: kCFAllocatorDefault, sampleBuffer: sample, sampleTimingEntryCount: count, sampleTimingArray: &timings, sampleBufferOut: &copy) == noErr else { return nil }
        return copy
    }
}

// MARK: - JSON Helpers

func printJSON(_ value: Any) {
    if let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]),
       let str = String(data: data, encoding: .utf8) {
        print(str)
        fflush(stdout)
    }
}

func fail(_ message: String, code: Int32 = 1) -> Never {
    printJSON(["ok": false, "error": message])
    exit(code)
}

func parseArgs() -> [String: String] {
    var dict: [String: String] = [:]
    let args = CommandLine.arguments
    var i = 2
    while i < args.count {
        let key = args[i]
        if key.hasPrefix("--") {
            let name = String(key.dropFirst(2))
            if i + 1 < args.count && !args[i + 1].hasPrefix("--") {
                dict[name] = args[i + 1]
                i += 2
            } else {
                dict[name] = "true"
                i += 1
            }
        } else {
            i += 1
        }
    }
    return dict
}

func authStatusString(_ status: AVAuthorizationStatus) -> String {
    switch status {
    case .authorized: return "authorized"
    case .denied: return "denied"
    case .restricted: return "restricted"
    case .notDetermined: return "notDetermined"
    @unknown default: return "unknown"
    }
}

// MARK: - Permissions / Sources / Devices

func cmdPermissions() {
    let sr = CGPreflightScreenCaptureAccess()
    let ax = AXIsProcessTrusted()
    let cam = authStatusString(AVCaptureDevice.authorizationStatus(for: .video))
    let mic = authStatusString(AVCaptureDevice.authorizationStatus(for: .audio))
    printJSON([
        "ok": true,
        "screenRecording": sr,
        "accessibility": ax,
        "camera": cam,
        "microphone": mic
    ])
}

func cmdDevices() {
    let videoSession = AVCaptureDevice.DiscoverySession(
        deviceTypes: [.builtInWideAngleCamera, .external],
        mediaType: .video,
        position: .unspecified
    )
    let audioSession = AVCaptureDevice.DiscoverySession(
        deviceTypes: [.microphone, .external],
        mediaType: .audio,
        position: .unspecified
    )
    let cameras = videoSession.devices.map { d -> [String: Any] in
        ["id": d.uniqueID, "name": d.localizedName]
    }
    let mics = audioSession.devices.map { d -> [String: Any] in
        ["id": d.uniqueID, "name": d.localizedName]
    }
    printJSON(["ok": true, "cameras": cameras, "microphones": mics])
}

func cmdSources() async {
    do {
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        let displays: [[String: Any]] = content.displays.enumerated().map { idx, d in
            [
                "id": String(d.displayID),
                "kind": "display",
                "title": "显示器 \(idx + 1) (\(d.width)×\(d.height))",
                "appName": "整个屏幕",
                "x": d.frame.origin.x,
                "y": d.frame.origin.y,
                "width": d.width,
                "height": d.height
            ]
        }
        let ownPid = ProcessInfo.processInfo.processIdentifier
        let windows: [[String: Any]] = content.windows.compactMap { w in
            guard w.windowLayer == 0,
                  w.frame.width >= 160,
                  w.frame.height >= 120,
                  let app = w.owningApplication,
                  app.processID != ownPid,
                  !(w.title ?? "").isEmpty else {
                return nil
            }
            return [
                "id": String(w.windowID),
                "kind": "window",
                "title": w.title ?? app.applicationName,
                "appName": app.applicationName,
                "bundleId": app.bundleIdentifier,
                "x": w.frame.origin.x,
                "y": w.frame.origin.y,
                "width": Int(w.frame.width),
                "height": Int(w.frame.height)
            ]
        }
        printJSON(["ok": true, "sources": displays + windows])
    } catch {
        fail("无法列出录制窗口：\(error.localizedDescription)")
    }
}

// MARK: - Pointer & Keyboard Event Recorder

final class EventTracker {
    private let lock = NSLock()
    private var events: [[String: Any]] = []
    private let clock: RecordingClock
    private var targetRect: CGRect
    private var tap: CFMachPort?
    private var runLoopSource: CFRunLoopSource?
    private var globalMonitor: Any?
    private var lastMoveMs: Int = -100

    init(clock: RecordingClock, targetRect: CGRect) {
        self.clock = clock
        self.targetRect = targetRect
    }

    func updateTargetRect(_ rect: CGRect) {
        lock.lock()
        self.targetRect = rect
        lock.unlock()
    }

    func start() {
        let mask: CGEventMask =
            (1 << CGEventType.mouseMoved.rawValue) |
            (1 << CGEventType.leftMouseDown.rawValue) |
            (1 << CGEventType.rightMouseDown.rawValue) |
            (1 << CGEventType.leftMouseDragged.rawValue) |
            (1 << CGEventType.scrollWheel.rawValue) |
            (1 << CGEventType.keyDown.rawValue)

        let selfPtr = Unmanaged.passUnretained(self).toOpaque()
        if let eventTap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .listenOnly,
            eventsOfInterest: mask,
            callback: { _, type, event, userInfo in
                guard let userInfo else { return Unmanaged.passUnretained(event) }
                let tracker = Unmanaged<EventTracker>.fromOpaque(userInfo).takeUnretainedValue()
                tracker.handleCGEvent(type: type, event: event)
                return Unmanaged.passUnretained(event)
            },
            userInfo: selfPtr
        ) {
            self.tap = eventTap
            let src = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, eventTap, 0)
            self.runLoopSource = src
            CFRunLoopAddSource(CFRunLoopGetMain(), src, .commonModes)
            CGEvent.tapEnable(tap: eventTap, enable: true)
            return
        }

        // Fallback if Accessibility permission is not yet granted:
        let nsMask: NSEvent.EventTypeMask = [.mouseMoved, .leftMouseDown, .rightMouseDown, .leftMouseDragged, .scrollWheel]
        self.globalMonitor = NSEvent.addGlobalMonitorForEvents(matching: nsMask) { [weak self] ev in
            self?.handleNSEvent(ev)
        }
    }

    private func recordPoint(type: String, screenPoint: CGPoint, button: String? = nil, key: String? = nil) {
        guard let time = clock.relative(CMClockGetTime(CMClockGetHostTimeClock())) else { return }
        let tMs = Int(time.seconds * 1000)
        lock.lock()
        defer { lock.unlock() }
        if type == "move" && (tMs - lastMoveMs) < 16 {
            return
        }
        if type == "move" { lastMoveMs = tMs }
        let rect = targetRect
        let u = rect.width > 1 ? min(1.0, max(0.0, (screenPoint.x - rect.origin.x) / rect.width)) : 0.5
        let v = rect.height > 1 ? min(1.0, max(0.0, (screenPoint.y - rect.origin.y) / rect.height)) : 0.5
        var entry: [String: Any] = [
            "tMs": tMs,
            "type": type,
            "u": (u * 10000).rounded() / 10000,
            "v": (v * 10000).rounded() / 10000
        ]
        if let button { entry["button"] = button }
        if let key { entry["key"] = key }
        events.append(entry)
    }

    private func handleCGEvent(type: CGEventType, event: CGEvent) {
        let loc = event.location
        switch type {
        case .mouseMoved, .leftMouseDragged:
            recordPoint(type: "move", screenPoint: loc)
        case .leftMouseDown:
            recordPoint(type: "click", screenPoint: loc, button: "left")
        case .rightMouseDown:
            recordPoint(type: "rightClick", screenPoint: loc, button: "right")
        case .scrollWheel:
            recordPoint(type: "wheel", screenPoint: loc)
        case .keyDown:
            let code = event.getIntegerValueField(.keyboardEventKeycode)
            recordPoint(type: "key", screenPoint: loc, key: "key_\(code)")
        default:
            break
        }
    }

    private func handleNSEvent(_ ev: NSEvent) {
        // NSEvent screen coordinates have origin at bottom-left of primary screen; flip Y to top-left
        let primaryHeight = NSScreen.screens.first?.frame.height ?? 1080
        let pt = CGPoint(x: ev.locationInWindow.x, y: primaryHeight - ev.locationInWindow.y)
        switch ev.type {
        case .mouseMoved, .leftMouseDragged:
            recordPoint(type: "move", screenPoint: pt)
        case .leftMouseDown:
            recordPoint(type: "click", screenPoint: pt, button: "left")
        case .rightMouseDown:
            recordPoint(type: "rightClick", screenPoint: pt, button: "right")
        case .scrollWheel:
            recordPoint(type: "wheel", screenPoint: pt)
        default:
            break
        }
    }

    func stop() -> [[String: Any]] {
        if let tap { CGEvent.tapEnable(tap: tap, enable: false) }
        if let src = runLoopSource { CFRunLoopRemoveSource(CFRunLoopGetMain(), src, .commonModes) }
        if let globalMonitor { NSEvent.removeMonitor(globalMonitor) }
        lock.lock()
        let snapshot = events
        lock.unlock()
        return snapshot
    }
}

// MARK: - Screen + Audio Writer

final class ScreenCaptureWriter: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
    private let writer: AVAssetWriter
    private let videoInput: AVAssetWriterInput
    private let audioInput: AVAssetWriterInput?
    private let audioWriter: AVAssetWriter?
    let queue = DispatchQueue(label: "org.aliang.screen.writer", qos: .userInitiated)
    private let clock: RecordingClock
    private var started = false
    private var audioStarted = false
    private(set) var droppedVideo = 0
    private(set) var droppedAudio = 0
    private var streamError: String?
    private(set) var lastDurationMs: Int = 0

    init(outputURL: URL, width: Int, height: Int, fps: Int, captureSystemAudio: Bool, clock: RecordingClock) throws {
        self.clock = clock
        if FileManager.default.fileExists(atPath: outputURL.path) {
            try FileManager.default.removeItem(at: outputURL)
        }
        self.writer = try AVAssetWriter(outputURL: outputURL, fileType: .mp4)
        let videoSettings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: width,
            AVVideoHeightKey: height,
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: max(8_000_000, width * height * 6),
                AVVideoExpectedSourceFrameRateKey: fps,
                AVVideoMaxKeyFrameIntervalKey: fps * 2,
                AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel
            ]
        ]
        self.videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
        self.videoInput.expectsMediaDataInRealTime = true
        self.writer.add(self.videoInput)

        if captureSystemAudio {
            let audioSettings: [String: Any] = [
                AVFormatIDKey: kAudioFormatMPEG4AAC,
                AVNumberOfChannelsKey: 2,
                AVSampleRateKey: 48000,
                AVEncoderBitRateKey: 192_000
            ]
            let aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
            aIn.expectsMediaDataInRealTime = true
            let audioURL = outputURL.deletingLastPathComponent().appendingPathComponent("sys.m4a")
            if FileManager.default.fileExists(atPath: audioURL.path) { try FileManager.default.removeItem(at: audioURL) }
            // Audio-only MPEG-4 preserves the edit list / initial host-clock offset.
            // AVFileType.m4a silently rebases AAC to its first packet.
            let aw = try AVAssetWriter(outputURL: audioURL, fileType: .mp4)
            aw.add(aIn)
            self.audioWriter = aw
            self.audioInput = aIn
        } else {
            self.audioWriter = nil
            self.audioInput = nil
        }
        super.init()
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer, of type: SCStreamOutputType) {
        guard sampleBuffer.isValid, let sampleBuffer = clock.retime(sampleBuffer) else { return }
        // SCStream invokes both outputs on our dedicated serial queue.
        do {
            let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
            lastDurationMs = max(lastDurationMs, Int(pts.seconds * 1000))
            switch type {
            case .screen:
                guard let attachments = CMSampleBufferGetSampleAttachmentsArray(sampleBuffer, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
                      attachments.first?[.status] as? Int == SCFrameStatus.complete.rawValue else { return }
                if !started {
                    printJSON(["status": "track-start", "track": "screen", "pts": pts.seconds])
                    guard writer.status == .unknown, writer.startWriting() else { return }
                    writer.startSession(atSourceTime: .zero)
                    started = true
                }
                if !videoInput.isReadyForMoreMediaData || !videoInput.append(sampleBuffer) { droppedVideo += 1 }
            case .audio:
                if let audioInput, let audioWriter {
                    if !audioStarted {
                        printJSON(["status": "track-start", "track": "systemAudio", "pts": pts.seconds])
                        guard audioWriter.status == .unknown, audioWriter.startWriting() else { return }
                        audioWriter.startSession(atSourceTime: .zero)
                        audioStarted = true
                    }
                    if !audioInput.isReadyForMoreMediaData || !audioInput.append(sampleBuffer) { droppedAudio += 1 }
                }
            case .microphone:
                break
            @unknown default:
                break
            }
        }
    }

    func finish() async {
        await withCheckedContinuation { cont in
            queue.async {
                let group = DispatchGroup()
                if self.started {
                    group.enter()
                    self.videoInput.markAsFinished()
                    self.writer.finishWriting { group.leave() }
                }
                if self.audioStarted, let aw = self.audioWriter {
                    group.enter()
                    self.audioInput?.markAsFinished()
                    aw.finishWriting { group.leave() }
                }
                group.notify(queue: self.queue) { cont.resume() }
            }
        }
    }

    var error: String? {
        streamError ?? writer.error?.localizedDescription ?? audioWriter?.error?.localizedDescription ?? (!started ? "未收到屏幕帧" : (audioWriter != nil && !audioStarted ? "未收到系统音频数据" : nil))
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) { streamError = error.localizedDescription }
}

// MARK: - Camera + Mic Writer

func cameraFormatIndex(_ formats: [(width: Int32, height: Int32, frameRates: [ClosedRange<Double>])]) throws -> Int {
    guard let index = formats.firstIndex(where: {
        $0.width == 1920 && $0.height == 1080 && $0.frameRates.contains(where: { $0.contains(30) })
    }) else {
        throw NSError(domain: "ALiangCapture", code: 1, userInfo: [NSLocalizedDescriptionKey: "摄像头不支持 1920×1080@30fps，未降级录制；请更换支持的设备"])
    }
    return index
}

func sameCameraFormat(_ a: AVCaptureDevice.Format, _ b: AVCaptureDevice.Format) -> Bool {
    // activeFormat may return a distinct wrapper object for the same format,
    // so compare the underlying format description instead of object identity.
    CMFormatDescriptionEqual(a.formatDescription, otherFormatDescription: b.formatDescription)
}

final class CameraMicRecorder: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, AVCaptureAudioDataOutputSampleBufferDelegate, @unchecked Sendable {
    private let session = AVCaptureSession()
    private var camWriter: AVAssetWriter?
    private var camVideoInput: AVAssetWriterInput?
    private var camStarted = false
    private var cameraDevice: AVCaptureDevice?
    private var cameraFormat: AVCaptureDevice.Format?
    private var cameraOutput: AVCaptureVideoDataOutput?
    private var cameraURL: URL?
    private var cameraError: String?
    private var receivedCamera = 0
    private var writtenCamera = 0
    private var captureDroppedCamera = 0
    private var firstCameraPTS: Double?
    private var lastCameraPTS: Double = 0
    private var micWriter: AVAssetWriter?
    private var micAudioInput: AVAssetWriterInput?
    private var micStarted = false
    private let queue = DispatchQueue(label: "org.aliang.cam.writer")
    private let clock: RecordingClock
    private let previewURL: URL?
    private let imageContext = CIContext()
    private var lastTelemetry: Double = 0
    private var lastPreview: Double = 0
    private(set) var droppedCamera = 0
    private(set) var droppedMic = 0

    init(cameraId: String?, micId: String?, camURL: URL?, micURL: URL?, clock: RecordingClock, previewURL: URL?) throws {
        self.clock = clock
        self.previewURL = previewURL
        super.init()
        session.beginConfiguration()
        var configuring = true
        defer { if configuring { session.commitConfiguration() } }

        if let cameraId, let camURL {
            guard let device = AVCaptureDevice(uniqueID: cameraId) else {
                throw NSError(domain: "ALiangCapture", code: 2, userInfo: [NSLocalizedDescriptionKey: "所选摄像头不可用，请重新选择设备"])
            }
            let formats = device.formats
            let index = try cameraFormatIndex(formats.map {
                let dims = CMVideoFormatDescriptionGetDimensions($0.formatDescription)
                return (dims.width, dims.height, $0.videoSupportedFrameRateRanges.map { $0.minFrameRate...$0.maxFrameRate })
            })
            let input = try AVCaptureDeviceInput(device: device)
            let out = AVCaptureVideoDataOutput()
            guard session.canAddInput(input) else {
                throw NSError(domain: "ALiangCapture", code: 3, userInfo: [NSLocalizedDescriptionKey: "无法添加摄像头输入"])
            }
            session.addInput(input)
            guard session.canAddOutput(out), session.canSetSessionPreset(.hd1920x1080) else {
                throw NSError(domain: "ALiangCapture", code: 4, userInfo: [NSLocalizedDescriptionKey: "无法配置摄像头 1920×1080 输出，未降级录制"])
            }
            session.sessionPreset = .hd1920x1080
            out.setSampleBufferDelegate(self, queue: queue)
            session.addOutput(out)
            cameraDevice = device
            cameraFormat = formats[index]
            cameraOutput = out
            cameraURL = camURL
        }

        if let micId, let micURL,
           let device = AVCaptureDevice(uniqueID: micId) ?? AVCaptureDevice.default(for: .audio) {
            let input = try AVCaptureDeviceInput(device: device)
            if session.canAddInput(input) { session.addInput(input) }
            if FileManager.default.fileExists(atPath: micURL.path) { try FileManager.default.removeItem(at: micURL) }
            let writer = try AVAssetWriter(outputURL: micURL, fileType: .mp4)
            let aSettings: [String: Any] = [
                AVFormatIDKey: kAudioFormatMPEG4AAC,
                AVNumberOfChannelsKey: 1,
                AVSampleRateKey: 48000,
                AVEncoderBitRateKey: 128_000
            ]
            let aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: aSettings)
            aIn.expectsMediaDataInRealTime = true
            writer.add(aIn)
            self.micWriter = writer
            self.micAudioInput = aIn

            let out = AVCaptureAudioDataOutput()
            out.setSampleBufferDelegate(self, queue: queue)
            if session.canAddOutput(out) { session.addOutput(out) }
        }
        // Apple AVCaptureDevice.h: batch topology/format changes, lock the device,
        // set format and both durations, unlock, then commit before reading back.
        let frameDuration = CMTime(value: 1, timescale: 30)
        if let device = cameraDevice, let format = cameraFormat {
            try device.lockForConfiguration()
            device.activeFormat = format
            device.activeVideoMinFrameDuration = frameDuration
            device.activeVideoMaxFrameDuration = frameDuration
            device.unlockForConfiguration()
        }
        session.commitConfiguration()
        configuring = false
        if let device = cameraDevice, let out = cameraOutput, let cameraFormat {
            let dims = CMVideoFormatDescriptionGetDimensions(device.activeFormat.formatDescription)
            guard sameCameraFormat(device.activeFormat, cameraFormat), dims.width == 1920, dims.height == 1080,
                  CMTimeCompare(device.activeVideoMinFrameDuration, frameDuration) == 0,
                  CMTimeCompare(device.activeVideoMaxFrameDuration, frameDuration) == 0 else {
                throw NSError(domain: "ALiangCapture", code: 5, userInfo: [NSLocalizedDescriptionKey: "摄像头最终配置不是所选 1920×1080@30fps，未降级录制"])
            }
            // Query after commit: supported output formats depend on activeFormat.
            // BGRA is already used by the screen writer and CoreImage preview.
            guard out.availableVideoPixelFormatTypes.contains(kCVPixelFormatType_32BGRA) else {
                throw NSError(domain: "ALiangCapture", code: 6, userInfo: [NSLocalizedDescriptionKey: "摄像头输出不支持 BGRA 像素格式，无法保证采集与写入一致"])
            }
            out.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
                                 kCVPixelBufferWidthKey as String: 1920, kCVPixelBufferHeightKey as String: 1080]
            printJSON(["status": "camera-configured", "deviceId": device.uniqueID, "deviceName": device.localizedName,
                       "width": dims.width, "height": dims.height, "sourcePixelFormat": CMFormatDescriptionGetMediaSubType(device.activeFormat.formatDescription),
                       "outputPixelFormat": kCVPixelFormatType_32BGRA,
                       "minFrameDuration": device.activeVideoMinFrameDuration.seconds, "maxFrameDuration": device.activeVideoMaxFrameDuration.seconds])
        }
    }

    func start() {
        session.startRunning()
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        guard sampleBuffer.isValid, let sampleBuffer = clock.retime(sampleBuffer, sourceClock: session.synchronizationClock) else { return }
        let now = ProcessInfo.processInfo.systemUptime
        if output is AVCaptureVideoDataOutput {
            guard cameraError == nil, let device = cameraDevice, let camURL = cameraURL,
                  let cameraFormat, let format = CMSampleBufferGetFormatDescription(sampleBuffer),
                  let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
            let dims = CMVideoFormatDescriptionGetDimensions(format)
            let activeDims = CMVideoFormatDescriptionGetDimensions(device.activeFormat.formatDescription)
            let frameDuration = CMTime(value: 1, timescale: 30)
            guard sameCameraFormat(device.activeFormat, cameraFormat), dims.width == 1920, dims.height == 1080,
                  activeDims.width == dims.width, activeDims.height == dims.height,
                  CVPixelBufferGetWidth(buffer) == Int(dims.width), CVPixelBufferGetHeight(buffer) == Int(dims.height),
                  CVPixelBufferGetPixelFormatType(buffer) == kCVPixelFormatType_32BGRA,
                  CMTimeCompare(device.activeVideoMinFrameDuration, frameDuration) == 0,
                  CMTimeCompare(device.activeVideoMaxFrameDuration, frameDuration) == 0 else {
                cameraError = "摄像头 sample/activeFormat/像素格式与 1920×1080@30fps 写入配置不一致，拒绝写入"
                printJSON(["status": "camera-error", "error": cameraError!])
                return
            }
            let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
            receivedCamera += 1
            if firstCameraPTS == nil { firstCameraPTS = pts }
            lastCameraPTS = pts
            if !camStarted {
                do {
                    let w = Int(dims.width)
                    let h = Int(dims.height)
                    if FileManager.default.fileExists(atPath: camURL.path) { try FileManager.default.removeItem(at: camURL) }
                    let writer = try AVAssetWriter(outputURL: camURL, fileType: .mp4)
                    let vSettings: [String: Any] = [
                        AVVideoCodecKey: AVVideoCodecType.h264,
                        AVVideoWidthKey: w,
                        AVVideoHeightKey: h,
                        AVVideoCompressionPropertiesKey: [
                            AVVideoAverageBitRateKey: max(8_000_000, min(24_000_000, w * h * 10))
                        ]
                    ]
                    let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: vSettings, sourceFormatHint: format)
                    vIn.expectsMediaDataInRealTime = true
                    guard writer.canAdd(vIn) else {
                        throw NSError(domain: "ALiangCapture", code: 7, userInfo: [NSLocalizedDescriptionKey: "无法添加摄像头视频写入轨"])
                    }
                    writer.add(vIn)
                    camWriter = writer
                    camVideoInput = vIn
                    guard writer.startWriting() else {
                        cameraError = writer.error?.localizedDescription ?? "摄像头写入器启动失败"
                        return
                    }
                    writer.startSession(atSourceTime: .zero)
                    camStarted = true
                    printJSON(["status": "camera-format", "sampleWidth": dims.width, "sampleHeight": dims.height,
                               "activeWidth": activeDims.width, "activeHeight": activeDims.height,
                               "writerWidth": w, "writerHeight": h, "samplePixelFormat": CVPixelBufferGetPixelFormatType(buffer),
                               "targetBitRate": max(8_000_000, min(24_000_000, w * h * 10))])
                    printJSON(["status": "track-start", "track": "camera", "pts": pts])
                } catch {
                    cameraError = error.localizedDescription
                    return
                }
            }
            guard let vIn = camVideoInput else { return }
            if !vIn.isReadyForMoreMediaData || !vIn.append(sampleBuffer) { droppedCamera += 1 }
            else { writtenCamera += 1 }
            if let previewURL, now - lastPreview >= 0.5, let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) {
                lastPreview = now
                let image = CIImage(cvPixelBuffer: buffer)
                let small = image.transformed(by: CGAffineTransform(scaleX: 240 / image.extent.width, y: 240 / image.extent.width))
                if let cg = imageContext.createCGImage(small, from: small.extent),
                   let data = NSBitmapImageRep(cgImage: cg).representation(using: .jpeg, properties: [.compressionFactor: 0.65]) {
                    try? data.write(to: previewURL, options: .atomic)
                    printJSON(["status": "preview", "previewPath": previewURL.path])
                }
            }
        } else if output is AVCaptureAudioDataOutput, let writer = micWriter, let aIn = micAudioInput {
            if !micStarted {
                printJSON(["status": "track-start", "track": "mic", "pts": CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds])
                guard writer.status == .unknown, writer.startWriting() else { return }
                writer.startSession(atSourceTime: .zero)
                micStarted = true
            }
            if !aIn.isReadyForMoreMediaData || !aIn.append(sampleBuffer) { droppedMic += 1 }
            if now - lastTelemetry >= 0.1 {
                lastTelemetry = now
                printJSON(["status": "level", "micLevel": microphonePeak(sampleBuffer)])
            }
        }
    }

    func captureOutput(_ output: AVCaptureOutput, didDrop sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        if output is AVCaptureVideoDataOutput { captureDroppedCamera += 1 }
    }

    private func microphonePeak(_ sample: CMSampleBuffer) -> Double {
        guard let format = CMSampleBufferGetFormatDescription(sample),
              let asbd = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee,
              let block = CMSampleBufferGetDataBuffer(sample) else { return 0 }
        var length = 0
        var bytes: UnsafeMutablePointer<Int8>?
        guard CMBlockBufferGetDataPointer(block, atOffset: 0, lengthAtOffsetOut: nil, totalLengthOut: &length, dataPointerOut: &bytes) == noErr, let bytes else { return 0 }
        let size = Int(asbd.mBitsPerChannel / 8)
        guard size > 0 else { return 0 }
        var peak: Double = 0
        for i in stride(from: 0, to: length - size + 1, by: size) {
            let p = UnsafeRawPointer(bytes.advanced(by: i))
            if asbd.mFormatFlags & kAudioFormatFlagIsFloat != 0 && size == 4 { peak = max(peak, abs(Double(p.loadUnaligned(as: Float.self)))) }
            else if size == 2 { peak = max(peak, abs(Double(p.loadUnaligned(as: Int16.self))) / 32768) }
            else if size == 4 { peak = max(peak, abs(Double(p.loadUnaligned(as: Int32.self))) / 2147483648) }
        }
        return min(1, peak)
    }

    var error: String? { cameraError ?? camWriter?.error?.localizedDescription ?? micWriter?.error?.localizedDescription ?? (cameraURL != nil && !camStarted ? "未收到摄像头帧" : (micWriter != nil && !micStarted ? "未收到麦克风数据" : nil)) }

    func finish() async {
        session.stopRunning()
        await withCheckedContinuation { cont in
            queue.async {
                let group = DispatchGroup()
                if self.camStarted, let w = self.camWriter {
                    group.enter()
                    self.camVideoInput?.markAsFinished()
                    w.finishWriting { group.leave() }
                }
                if self.micStarted, let w = self.micWriter {
                    group.enter()
                    self.micAudioInput?.markAsFinished()
                    w.finishWriting { group.leave() }
                }
                group.notify(queue: self.queue) {
                    if self.cameraURL != nil {
                        let span = self.lastCameraPTS - (self.firstCameraPTS ?? self.lastCameraPTS)
                        printJSON(["status": "camera-summary", "receivedFrames": self.receivedCamera, "writtenFrames": self.writtenCamera,
                                   "captureDroppedFrames": self.captureDroppedCamera, "writerDroppedFrames": self.droppedCamera,
                                   "firstPTS": self.firstCameraPTS as Any? ?? NSNull(), "lastPTS": self.lastCameraPTS,
                                   "observedFPS": span > 0 ? Double(self.receivedCamera - 1) / span : 0,
                                   "writerStatus": self.camWriter?.status.rawValue ?? -1])
                    }
                    cont.resume()
                }
            }
        }
    }
}

// MARK: - Record Command

func cmdRecord(args: [String: String]) async {
    guard let outDirPath = args["out-dir"] else { fail("缺少 --out-dir") }
    let outDir = URL(fileURLWithPath: outDirPath)
    try? FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)

    let voiceOnly = args["voice-only"] == "true"
    let fps = Int(args["fps"] ?? "60") ?? 60
    let captureSysAudio = args["system-audio"] == "true"
    let micId = args["mic-id"]
    let camId = args["camera-id"]
    let camURL = camId != nil ? outDir.appendingPathComponent("camera.mp4") : nil
    let micURL = micId != nil ? outDir.appendingPathComponent("mic.m4a") : nil
    let screenURL = outDir.appendingPathComponent("screen.mp4")
    let sysURL = outDir.appendingPathComponent("sys.m4a")
    let eventsURL = outDir.appendingPathComponent("events.json")
    let clock = RecordingClock()
    let maxWidth = min(3840, max(640, Int(args["max-width"] ?? "3840") ?? 3840))
    var targetWindowID: CGWindowID?

    var stream: SCStream?
    var screenWriter: ScreenCaptureWriter?
    var targetRect = CGRect(x: 0, y: 0, width: 1920, height: 1080)
    var outWidth = 1920
    var outHeight = 1080
    var excludedWindowCount = 0

    if !voiceOnly {
        let sourceKind = args["source-kind"] ?? "display"
        let sourceId = args["source-id"]
        let excludedBundleIds = Set(
            (args["exclude-bundle-ids"] ?? "")
                .split(separator: ",")
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
        )
        let excludedAppNames = Set(
            (args["exclude-app-names"] ?? "")
                .split(separator: ",")
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
        )
        do {
            let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
            let filter: SCContentFilter
            if sourceKind == "window" {
                guard let sid = sourceId, let wid = UInt32(sid), let win = content.windows.first(where: { $0.windowID == wid }) else {
                    fail("目标窗口已关闭，请重新选择录制窗口")
                }
                filter = SCContentFilter(desktopIndependentWindow: win)
                targetRect = win.frame
                targetWindowID = wid
                outWidth = max(2, Int(win.frame.width * CGFloat(filter.pointPixelScale)))
                outHeight = max(2, Int(win.frame.height * CGFloat(filter.pointPixelScale)))
            } else {
                let disp = content.displays.first(where: { String($0.displayID) == sourceId }) ?? content.displays.first
                guard let disp else { fail("找不到可用的显示器") }
                let excludedWindows = content.windows.filter { w in
                    guard let app = w.owningApplication else { return false }
                    return excludedBundleIds.contains(app.bundleIdentifier) || excludedAppNames.contains(app.applicationName)
                }
                excludedWindowCount = excludedWindows.count
                filter = SCContentFilter(display: disp, excludingWindows: excludedWindows)
                targetRect = disp.frame
                outWidth = CGDisplayPixelsWide(disp.displayID)
                outHeight = CGDisplayPixelsHigh(disp.displayID)
            }
            // Keep video dimensions even and <= 3840x2160 for fast H264 encode
            if outWidth > maxWidth {
                let scale = Double(maxWidth) / Double(outWidth)
                outWidth = maxWidth
                outHeight = Int(Double(outHeight) * scale)
            }
            outWidth -= outWidth % 2
            outHeight -= outHeight % 2

            let config = SCStreamConfiguration()
            config.width = outWidth
            config.height = outHeight
            config.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(fps))
            config.showsCursor = false
            config.capturesAudio = captureSysAudio
            config.queueDepth = 8
            config.sampleRate = 48000
            config.channelCount = 2
            config.pixelFormat = kCVPixelFormatType_32BGRA

            let writer = try ScreenCaptureWriter(
                outputURL: screenURL,
                width: outWidth,
                height: outHeight,
                fps: fps,
                captureSystemAudio: captureSysAudio,
                clock: clock
            )
            let sc = SCStream(filter: filter, configuration: config, delegate: writer)
            try sc.addStreamOutput(writer, type: .screen, sampleHandlerQueue: writer.queue)
            if captureSysAudio {
                try sc.addStreamOutput(writer, type: .audio, sampleHandlerQueue: writer.queue)
            }
            try await sc.startCapture()
            stream = sc
            screenWriter = writer
        } catch {
            fail("启动屏幕录制失败：\(error.localizedDescription)")
        }
    }

    var camMic: CameraMicRecorder?
    if camId != nil || micId != nil {
        do {
            let rec = try CameraMicRecorder(cameraId: camId, micId: micId, camURL: camURL, micURL: micURL, clock: clock,
                                            previewURL: args["camera-preview"] == "true" ? outDir.appendingPathComponent("preview.jpg") : nil)
            rec.start()
            camMic = rec
        } catch {
            fail("启动摄像头/麦克风失败：\(error.localizedDescription)")
        }
    }

    let tracker = EventTracker(clock: clock, targetRect: targetRect)
    if !voiceOnly { tracker.start() }
    var windowTimer: DispatchSourceTimer?
    if let wid = targetWindowID {
        let timer = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "org.aliang.window.frame"))
        timer.schedule(deadline: .now(), repeating: .milliseconds(100))
        timer.setEventHandler {
            if let list = CGWindowListCopyWindowInfo(.optionIncludingWindow, wid) as? [[String: Any]],
               let bounds = list.first?[kCGWindowBounds as String] as? [String: Any],
               let rect = CGRect(dictionaryRepresentation: bounds as CFDictionary) { tracker.updateTargetRect(rect) }
        }
        timer.resume()
        windowTimer = timer
    }

    printJSON([
        "ok": true,
        "status": "recording",
        "width": outWidth,
        "height": outHeight,
        "excludedWindowCount": excludedWindowCount
    ])

    // Wait for STOP command on stdin on background thread, keeping Main RunLoop active for CGEventTap
    await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
        DispatchQueue.global(qos: .userInitiated).async {
            while let line = readLine() {
                let command = line.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
                if command == "STOP" { break }
                if command == "PAUSE" || command == "RESUME" {
                    clock.setPaused(command == "PAUSE")
                    printJSON(["ok": true, "status": command == "PAUSE" ? "paused" : "recording", "elapsedMs": clock.elapsedMs])
                }
            }
            cont.resume()
        }
    }

    let wallMs = clock.elapsedMs
    windowTimer?.cancel()
    let events = tracker.stop()
    printJSON(["ok": true, "status": "finalizing"])
    if let stream { try? await stream.stopCapture() }
    await screenWriter?.finish()
    await camMic?.finish()

    if let error = screenWriter?.error ?? camMic?.error { fail("录制写盘失败：\(error)") }

    if !voiceOnly, let data = try? JSONSerialization.data(withJSONObject: events, options: []) {
        try? data.write(to: eventsURL)
    }

    let existingPath: (URL?, Bool) -> Any = { url, enabled in
        if enabled, let u = url, FileManager.default.fileExists(atPath: u.path) { return u.path }
        return NSNull()
    }

    printJSON([
        "ok": true,
        "status": "stopped",
        "durationMs": max(screenWriter?.lastDurationMs ?? 0, wallMs),
        "screenPath": existingPath(screenURL, !voiceOnly),
        "cameraPath": existingPath(camURL, camURL != nil),
        "micPath": existingPath(micURL, micURL != nil),
        "sysAudioPath": existingPath(sysURL, captureSysAudio && !voiceOnly),
        "eventsPath": existingPath(eventsURL, !voiceOnly),
        "width": outWidth,
        "height": outHeight,
        "eventCount": events.count,
        "droppedFrames": ["screen": screenWriter?.droppedVideo ?? 0, "systemAudio": screenWriter?.droppedAudio ?? 0,
                          "camera": camMic?.droppedCamera ?? 0, "mic": camMic?.droppedMic ?? 0],
        "clock": "hostTime",
        "hostStartSeconds": clock.startTime.seconds
    ])
}

// MARK: - Vision Face Tracking (for 人脸居中) & OCR

func cmdFaceTrack(args: [String: String]) async {
    guard let videoPath = args["video"], let outPath = args["out"] else {
        fail("缺少 --video 或 --out")
    }
    let fps = Double(args["fps"] ?? "6") ?? 6.0
    let asset = AVURLAsset(url: URL(fileURLWithPath: videoPath))
    guard let dur = try? await asset.load(.duration) else {
        fail("无法加载视频时长")
    }
    let totalSec = CMTimeGetSeconds(dur)
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = CMTime(seconds: 0.08, preferredTimescale: 600)
    generator.requestedTimeToleranceAfter = CMTime(seconds: 0.08, preferredTimescale: 600)

    var samples: [[String: Any]] = []
    let step = 1.0 / max(1.0, fps)
    var t = 0.0
    while t <= totalSec {
        let cmTime = CMTime(seconds: t, preferredTimescale: 600)
        if let cgImg = try? generator.copyCGImage(at: cmTime, actualTime: nil) {
            let request = VNDetectFaceRectanglesRequest()
            let handler = VNImageRequestHandler(cgImage: cgImg, options: [:])
            try? handler.perform([request])
            if let best = request.results?.max(by: { ($0.boundingBox.width * $0.boundingBox.height) < ($1.boundingBox.width * $1.boundingBox.height) }) {
                // Vision boundingBox origin is bottom-left; convert Y to top-left
                let box = best.boundingBox
                let cx = box.midX
                let cy = 1.0 - box.midY
                samples.append([
                    "tMs": Int(t * 1000),
                    "cx": (cx * 10000).rounded() / 10000,
                    "cy": (cy * 10000).rounded() / 10000,
                    "width": (box.width * 10000).rounded() / 10000,
                    "height": (box.height * 10000).rounded() / 10000,
                    "confidence": best.confidence
                ])
            }
        }
        t += step
    }
    if let data = try? JSONSerialization.data(withJSONObject: samples, options: []) {
        try? data.write(to: URL(fileURLWithPath: outPath))
    }
    printJSON(["ok": true, "sampleCount": samples.count, "out": outPath])
}

func cmdOCR(args: [String: String]) {
    guard let imgPath = args["image"],
          let nsImg = NSImage(contentsOfFile: imgPath),
          let cgImg = nsImg.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        fail("无法读取图片")
    }
    let req = VNRecognizeTextRequest()
    req.recognitionLanguages = ["zh-Hans", "en-US"]
    req.recognitionLevel = .accurate
    let handler = VNImageRequestHandler(cgImage: cgImg, options: [:])
    do {
        try handler.perform([req])
        let boxes: [[String: Any]] = (req.results ?? []).compactMap { obs in
            guard let top = obs.topCandidates(1).first else { return nil }
            let bb = obs.boundingBox
            return [
                "text": top.string,
                "x": bb.origin.x,
                "y": 1.0 - bb.origin.y - bb.size.height,
                "width": bb.size.width,
                "height": bb.size.height
            ]
        }
        printJSON(["ok": true, "boxes": boxes])
    } catch {
        fail("OCR 识别失败：\(error.localizedDescription)")
    }
}

// MARK: - Entry Point

let sub = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : ""
let args = parseArgs()

// Initialize WindowServer on the main thread without a Dock icon or activation.
// SCContentFilter(window:) otherwise aborts in a standalone helper on macOS.
_ = NSApplication.shared
NSApp.setActivationPolicy(.prohibited)

Task {
    switch sub {
    case "permissions":
        cmdPermissions()
    case "devices":
        cmdDevices()
    case "sources":
        await cmdSources()
    case "record":
        await cmdRecord(args: args)
    case "face-track":
        await cmdFaceTrack(args: args)
    case "ocr":
        cmdOCR(args: args)
    default:
        fail("未知子命令：\(sub)。支持：permissions | devices | sources | record | face-track | ocr")
    }
    exit(0)
}

RunLoop.main.run()
