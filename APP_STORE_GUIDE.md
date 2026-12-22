# TradeFloor — Apple App Store Publishing Guide (Capacitor iOS)

TradeFloor is pre-configured with **Capacitor 6** (`com.tradefloor.app`), iOS safe-area insets, PWA metadata, and Apple App Store compliance features (including in-app Account Deletion per **Guideline 5.1.1(v)**).

## 1. Prerequisites (on macOS)
- **Xcode 15+** installed from the Mac App Store
- **CocoaPods**: `sudo gem install cocoapods` (or `brew install cocoapods`)
- **Node.js 22+** (Node 24 recommended)
- An **Apple Developer Program** membership ($99/year)

## 2. Build & Open the Native iOS Project
```bash
npm install
npm run build
npx cap add ios
npx cap sync ios
npx cap open ios
```

## 3. Configure Signing & Capabilities in Xcode
1. Select the **App** target in Xcode &rarr; **Signing & Capabilities**.
2. Choose your Apple Developer **Team**.
3. Verify Bundle Identifier is `com.tradefloor.app` (or your custom reverse-DNS ID).
4. Set **Deployment Target** to **iOS 15.0+**.
5. Replace the default AppIcon asset in `ios/App/App/Assets.xcassets/AppIcon.appiconset` with `public/icon-512.png` (or a 1024×1024 export of `public/logo.png`).

## 4. Production API Endpoint
When running inside the native iOS wrapper, point API calls to your hosted TradeFloor backend (e.g., Railway, Fly.io, or Render) by setting `server.url` or proxying `/api` to your HTTPS backend domain.

## 5. TestFlight & App Store Connect
1. In Xcode, select **Any iOS Device (arm64)** &rarr; **Product &rarr; Archive**.
2. Click **Distribute App &rarr; App Store Connect &rarr; Upload**.
3. In App Store Connect:
   - Upload **6.7" iPhone** and **6.5" iPhone** screenshots (Dashboard, Deal Desk, Inventory Vault, Sales Ledger).
   - Provide your **Privacy Policy URL** and **Support URL**.
   - Under **App Privacy**, declare only Email Address and User Content (Inventory/Sales), linked to user identity, **not used for tracking**.
4. Submit to **TestFlight** first, test on a real iPhone at a card table, then submit for **App Store Review**.

## 6. Apple Review Checklist (Already Built In)
- [x] **Guideline 5.1.1(v) Account Deletion**: Working self-serve account & data deletion in *Settings &rarr; Danger Zone*.
- [x] **Guideline 4.2 Minimum Functionality**: Native-feeling mobile bottom tab navigation, Deal Desk show calculator, real-time lookup, and offline-safe CSV export.
- [x] **Guideline 2.1 Demo Access**: Instant Demo Vendor Workspace opens on launch with rich sample inventory so Apple Reviewers can test every workflow immediately without creating an account.
