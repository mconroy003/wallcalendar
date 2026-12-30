import UIKit

// Apps built with the iOS 27 SDK (Xcode 27) crash at launch without a scene
// delegate. UIKit creates the window and loads Main.storyboard itself, because
// Info.plist sets UISceneStoryboardFile -- don't also create a window here, or
// the web view gets loaded twice.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

}
