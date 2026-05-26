// IMPORTANTE: este import debe ser el primero siempre
import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';
import App from './App';

// registerRootComponent llama a AppRegistry.registerComponent('main', () => App)
// y asegura que el entorno esté correctamente configurado tanto en Expo Go
// como en una build nativa.
registerRootComponent(App);
