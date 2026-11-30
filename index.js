/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { setPushBackgroundHandler } from './src/lib/push';

// Push notifications: has to be set before the app registers.
setPushBackgroundHandler();

AppRegistry.registerComponent(appName, () => App);
