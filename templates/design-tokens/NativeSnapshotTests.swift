// Native snapshot test helper (#14 / #15). This file is not installed in any app.
// Copy into an iOS host-application XCTest target only when adopting the template.
// Prerequisites, not installed here:
// - SnapshotTesting: https://github.com/pointfreeco/swift-snapshot-testing (MIT)
// - AccessibilitySnapshot: https://github.com/cashapp/AccessibilitySnapshot (Apache-2.0)
// Keep package licenses/notices when adopting them. This helper is original glue code.
//
// Subclass NativeSnapshotTests and add test methods using your real screen fixtures.
// Call assertNativeSnapshots once per normal / empty / loading / error state.
// Supply deterministic data (including long Mongolian text with Ө / Ү), a fixed
// locale, clock and network responses; finish async loading before snapshotting.
// Compare baselines on the same Xcode, iOS Simulator runtime, device and locale.
// Review newly recorded baselines; recording a baseline does not prove correctness.
//
// Example inside a subclass after importing the adopting app's module:
// @MainActor func testSettings() {
//     assertNativeSnapshots(state: "settings-normal") {
//         UIHostingController(rootView: SettingsView(model: .fixture)
//             .environment(\.locale, Locale(identifier: "mn")))
//     }
// }
// UIKit screens can return their UIViewController directly from the same closure.
// This is a helper, not a runnable test suite until real test methods are supplied.
// Accessibility overlays approximate VoiceOver output: manually verify reading
// order, focus after navigation, custom actions and completing the primary flow.
// Snapshots do not verify animation timing, keyboard-extension latency or haptics.

import AccessibilitySnapshot
import SnapshotTesting
import UIKit
import XCTest

class NativeSnapshotTests: XCTestCase {
    @MainActor
    func assertNativeSnapshots(
        state: String,
        makeViewController: () -> UIViewController,
        file: StaticString = #filePath,
        testName: String = #function,
        line: UInt = #line
    ) {
        let devices: [(String, ViewImageConfig)] = [
            ("small", .iPhoneSe),
            ("large", .iPhone13ProMax),
        ]
        let appearances: [(String, UIUserInterfaceStyle)] = [
            ("light", .light),
            ("dark", .dark),
        ]
        let textSizes: [(String, UIContentSizeCategory)] = [
            ("body", .large),
            ("ax5", .accessibilityExtraExtraExtraLarge),
        ]

        for (deviceName, device) in devices {
            for (appearanceName, appearance) in appearances {
                for (textName, textSize) in textSizes {
                    // A fresh screen prevents state leaking across configurations.
                    let screen = makeViewController()
                    let container = UIViewController()
                    let traits = UITraitCollection(traitsFrom: [
                        UITraitCollection(userInterfaceStyle: appearance),
                        UITraitCollection(preferredContentSizeCategory: textSize),
                    ])
                    container.addChild(screen)
                    container.setOverrideTraitCollection(traits, forChild: screen)
                    container.view.addSubview(screen.view)
                    screen.view.translatesAutoresizingMaskIntoConstraints = false
                    NSLayoutConstraint.activate([
                        screen.view.leadingAnchor.constraint(equalTo: container.view.leadingAnchor),
                        screen.view.trailingAnchor.constraint(equalTo: container.view.trailingAnchor),
                        screen.view.topAnchor.constraint(equalTo: container.view.topAnchor),
                        screen.view.bottomAnchor.constraint(equalTo: container.view.bottomAnchor),
                    ])
                    screen.didMove(toParent: container)

                    guard let size = device.size else {
                        XCTFail("A fixed device size is required", file: file, line: line)
                        return
                    }
                    let previousKeyWindow = UIApplication.shared.connectedScenes
                        .compactMap { $0 as? UIWindowScene }
                        .flatMap(\.windows)
                        .first(where: \.isKeyWindow)
                    let window: UIWindow
                    if let scene = previousKeyWindow?.windowScene {
                        window = UIWindow(windowScene: scene)
                        window.frame = CGRect(origin: .zero, size: size)
                    } else {
                        window = UIWindow(frame: CGRect(origin: .zero, size: size))
                    }
                    window.overrideUserInterfaceStyle = appearance
                    window.rootViewController = container
                    window.makeKeyAndVisible()
                    defer {
                        window.isHidden = true
                        window.rootViewController = nil
                        previousKeyWindow?.makeKey()
                    }
                    container.view.frame = CGRect(origin: .zero, size: size)
                    container.view.layoutIfNeeded()

                    let name = "\(state)-\(deviceName)-\(appearanceName)-\(textName)"
                    assertSnapshot(
                        of: container,
                        as: .image(on: device, traits: traits),
                        named: "\(name)-visual",
                        file: file, testName: testName, line: line
                    )
                    container.view.layoutIfNeeded()
                    assertSnapshot(
                        of: container,
                        as: .accessibilityImage,
                        named: "\(name)-accessibility",
                        file: file, testName: testName, line: line
                    )
                }
            }
        }
    }
}
