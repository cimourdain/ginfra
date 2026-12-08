import { createApp } from "vue"
import "bulma/css/bulma.min.css"
import { initTheme } from "./theme"
import { loadSettings } from "./lib/settings"
import "./style.css"
import App from "./App.vue"

initTheme()
// mounted once the settings are known: a snapshot opened earlier would miss the default Diagram View Configuration
loadSettings().finally(() => createApp(App).mount("#app"))
