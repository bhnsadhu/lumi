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
        app.launch()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 15))
        let web = app.webViews
        let language = Locale.preferredLanguages.first?.prefix(2)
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
            attachment.name = "Lumi-" + name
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
        capture("01-discover", with: button(rank + "La La Land"), timeout: 30)
        tap(button(rank + "Dune: Part Two"))
        tap(web.switches[liked])
        tap(button(rank + "La La Land"))
        tap(web.switches[liked])
        capture("02-compare", with: button(prefer + "Dune: Part Two"))
        tap(button(prefer + "La La Land"))

        // The card's midpoint can sit under the fixed tab bar. Tap its visible upper left.
        let suggestion = button(view + "Whiplash")
        XCTAssertTrue(suggestion.exists || suggestion.waitForExistence(timeout: 7))
        suggestion.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.075)).tap()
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
        tap(button(text("Export library", "Exportar biblioteca", "Exporter la bibliothèque")))

        // iOS can put the extension in the title or in a separate file-type caption.
        let shareSheet = app.otherElements["ShareSheet.RemoteContainerView"]
        let labels = shareSheet.descendants(matching: .any)
        let file = labels.matching(NSPredicate(format: "label IN %@", ["lumi-library.json", "lumi-library"])).firstMatch
        XCTAssertTrue(file.waitForExistence(timeout: 10))
        if file.label == "lumi-library" {
            let type = labels.matching(NSPredicate(format: "label BEGINSWITH %@", "JSON")).firstMatch
            XCTAssertTrue(type.waitForExistence(timeout: 5))
        }
    }
}
