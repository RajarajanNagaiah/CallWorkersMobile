import { registerRootComponent } from "expo";

// Background task definitions must run before the app renders (Android may start JS only for the task).
import "./src/worker/onlineTracking";
import App from "./src/App";

registerRootComponent(App);
