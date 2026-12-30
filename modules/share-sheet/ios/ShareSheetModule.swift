import ExpoModulesCore
import UIKit

// React Native's Share asks for a popover, which newer iOS shows cut off at the screen edge on
// iPhone. This presents the share sheet as a sheet from the bottom on iPhone, and as a popover
// only on iPad, where one is required.
public class ShareSheetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ShareSheet")

    AsyncFunction("copy") { (text: String) in
      UIPasteboard.general.string = text
    }.runOnQueue(.main)

    AsyncFunction("share") { (message: String, subject: String?, promise: Promise) in
      guard let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.reject("E_NO_SCREEN", "There is no screen to show the share sheet on")
        return
      }
      let sheet = UIActivityViewController(activityItems: [message], applicationActivities: nil)
      if let subject = subject, !subject.isEmpty {
        sheet.setValue(subject, forKey: "subject")
      }
      if UIDevice.current.userInterfaceIdiom == .pad {
        sheet.modalPresentationStyle = .popover
        if let popover = sheet.popoverPresentationController {
          let bounds = presenter.view.bounds
          popover.sourceView = presenter.view
          popover.sourceRect = CGRect(x: bounds.midX, y: bounds.maxY, width: 0, height: 0)
          popover.permittedArrowDirections = []
        }
      } else {
        // Some iOS versions still float the share sheet as a popover on iPhone unless it is
        // asked for as a sheet, so ask for one: full width, rising from the bottom.
        sheet.modalPresentationStyle = .pageSheet
        if let bottom = sheet.sheetPresentationController {
          bottom.detents = [.medium(), .large()]
          bottom.prefersGrabberVisible = true
        }
      }
      sheet.completionWithItemsHandler = { _, completed, _, _ in
        promise.resolve(completed)
      }
      presenter.present(sheet, animated: true)
    }.runOnQueue(.main)
  }
}
