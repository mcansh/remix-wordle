import { createAssetResolver } from "pitlane/assets"
import manifest from "pitlane/assets/manifest"

export const assets = createAssetResolver(manifest)
export const scriptEntry = await assets.getScriptEntry("app/entry.browser.ts")
export const stylesheetHref = await assets.getHref("app/app.css")
export const stylesheets = await assets.getStylesheets("app/entry.server.ts")
