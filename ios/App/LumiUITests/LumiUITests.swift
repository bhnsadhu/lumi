import UIKit
import XCTest

final class LumiUITests: XCTestCase {
    // WebKit can publish controls to XCTest before drawing the first frame.
    // Check for dark content in the app, ignoring the iOS status and home bars.
    private func isPainted(_ screenshot: XCUIScreenshot) -> Bool {
        guard let image = screenshot.image.cgImage else { return false }
        var pixels = [UInt8](repeating: 255, count: 20 * 40)
        return pixels.withUnsafeMutableBytes { bytes in
            guard let context = CGContext(data: bytes.baseAddress, width: 20, height: 40,
                                          bitsPerComponent: 8, bytesPerRow: 20,
                                          space: CGColorSpaceCreateDeviceGray(),
                                          bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
            context.draw(image, in: CGRect(x: 0, y: 0, width: 20, height: 40))
            return bytes[80..<720].contains { $0 < 180 }
        }
    }

    @MainActor
    func testRankSaveAndRelaunch() {
        continueAfterFailure = false
        let app = XCUIApplication()
        let requested = ProcessInfo.processInfo.environment["LUMI_CAPTURE_LOCALE"]
        let language = (requested ?? Locale.preferredLanguages.first ?? "en").prefix(2)
        if let requested {
            app.launchArguments += ["-AppleLanguages", "(\(language))", "-AppleLocale",
                                    requested.replacingOccurrences(of: "-", with: "_")]
        }
        app.launch()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 15))
        let web = app.webViews
        func text(_ en: String, _ es: String, _ fr: String) -> String {
            switch language {
            case "es": es
            case "fr": fr
            default: en
            }
        }

        func button(_ prefix: String) -> XCUIElement {
            web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        }

        func tap(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
            XCTAssertTrue(element.exists || element.waitForExistence(timeout: 7), "Missing \(element)", file: file, line: line)
            element.tap()
        }

        func capture(_ name: String, with element: XCUIElement, timeout: TimeInterval = 7) {
            XCTAssertTrue(element.waitForExistence(timeout: timeout), "Missing content for \(name)")
            var screenshot = XCUIScreen.main.screenshot()
            let deadline = Date().addingTimeInterval(10)
            while !isPainted(screenshot), Date() < deadline {
                RunLoop.current.run(until: Date().addingTimeInterval(0.25))
                screenshot = XCUIScreen.main.screenshot()
            }
            XCTAssertTrue(isPainted(screenshot), "Blank screenshot for \(name)")
            let attachment = XCTAttachment(data: screenshot.pngRepresentation, uniformTypeIdentifier: "public.png")
            attachment.name = "Lumi-" + (requested.map { $0 + "-" } ?? "") + name
            attachment.lifetime = .keepAlways
            add(attachment)
        }

        let rank = text("Rank ", "Valorar ", "Classer ")
        let liked = text("Liked it", "Me gustó", "J’ai aimé")
        let prefer = text("I prefer ", "Prefiero ", "Je préfère ")
        let view = text("View ", "Ver ficha de ", "Voir la fiche de ")
        let watchlist = text("Watchlist", "Por ver", "À voir")
        let rankings = text("Rankings", "Ranking", "Classement")
        let close = text("Close dialog", "Cerrar ventana", "Fermer la fenêtre")

        // A cold simulator can expose WKWebView before its first document is interactive.
        capture("01-discover", with: button(rank + "La La Land"), timeout: 45)
        let firstFilm = button(rank + "Dune: Part Two")
        let reaction = web.switches[liked]
        XCTAssertTrue(firstFilm.wait(for: \.isHittable, toEqual: true, timeout: 10))
        firstFilm.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)).tap()
        // A first-boot simulator can drop the initial event while WebKit attaches.
        // Only retry on the unchanged Discover screen, never on a sheet.
        if !reaction.waitForExistence(timeout: 4), firstFilm.exists, firstFilm.isHittable,
           !button(close).exists {
            XCTContext.runActivity(named: "Repeat first tap on unchanged Discover screen") { _ in
                firstFilm.tap()
            }
        }
        tap(reaction)
        tap(button(rank + "La La Land"))
        tap(web.switches[liked])
        capture("02-compare", with: button(prefer + "Dune: Part Two"))
        tap(button(prefer + "La La Land"))

        // The confirmation and fixed tabs can cover the first row. Scroll the
        // recommendation into view before tapping the middle of its cover.
        let suggestion = button(view + "Whiplash")
        XCTAssertTrue(suggestion.exists || suggestion.waitForExistence(timeout: 7))
        let viewport = web.firstMatch
        let target = CGVector(dx: 0.4, dy: 0.35)
        let safeBottom = viewport.frame.maxY - 200
        if suggestion.coordinate(withNormalizedOffset: target).screenPoint.y > safeBottom {
            let start = viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.63))
            let end = viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.24))
            start.press(forDuration: 0.08, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.25)
        }
        let cover = suggestion.coordinate(withNormalizedOffset: target)
        XCTAssertGreaterThan(cover.screenPoint.y, viewport.frame.minY + 140)
        XCTAssertLessThan(cover.screenPoint.y, safeBottom)
        cover.tap()
        let reason = text("From the director of La La Land, which you liked.",
                          "De quien dirigió La La Land, que te gustó.",
                          "Même réalisation que La La Land, que tu as aimé.")
        capture("03-recommendation", with: web.staticTexts[reason])
        tap(web.switches[text("Watch later", "Ver más tarde", "Voir plus tard")])
        XCTAssertTrue(web.switches[text("Saved", "Guardada", "Enregistré")].waitForExistence(timeout: 5))
        tap(button(close))

        app.terminate()
        app.launch()
        tap(web.links[watchlist])
        XCTAssertTrue(button(view + "Whiplash").waitForExistence(timeout: 5))
        tap(web.links[rankings])
        let first = button(view + "La La Land " + liked)
        let second = button(view + "Dune: Part Two " + liked)
        XCTAssertTrue(first.waitForExistence(timeout: 5))
        XCTAssertTrue(second.exists)
        XCTAssertLessThan(first.frame.minY, second.frame.minY)
        tap(web.links[text("You", "Tú", "Moi")])
        let export = button(text("Export library", "Exportar biblioteca", "Exporter la bibliothèque"))
        XCTAssertTrue(export.waitForExistence(timeout: 7))
        // WebKit reports controls behind the fixed tabs as visible. The account
        // panel makes this page taller, so bring the full button above the tabs.
        let tabBarTop = web.links[text("You", "Tú", "Moi")].frame.minY - 44
        if export.frame.maxY > tabBarTop {
            web.firstMatch.swipeUp(velocity: .slow)
        }
        XCTAssertLessThanOrEqual(export.frame.maxY, tabBarTop)
        tap(export)

        // iOS can put the extension in the title or in a separate file-type caption.
        let shareSheet = app.otherElements["ShareSheet.RemoteContainerView"]
        XCTAssertTrue(shareSheet.waitForExistence(timeout: 20))
        // The remote activity extension can start long after its container appears
        // on the first launch of a disposable simulator.
        let labels = shareSheet.descendants(matching: .any)
        let file = labels.matching(NSPredicate(format: "label IN %@", ["lumi-library.json", "lumi-library"])).firstMatch
        XCTAssertTrue(file.waitForExistence(timeout: 45))
        if file.label == "lumi-library" {
            let type = labels.matching(NSPredicate(format: "label BEGINSWITH %@", "JSON")).firstMatch
            XCTAssertTrue(type.waitForExistence(timeout: 5))
        }
    }
}
