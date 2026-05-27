import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import HomeScreen        from './src/screens/HomeScreen';
import CallScreen        from './src/screens/CallScreen';
import OfflineCallScreen from './src/screens/OfflineCallScreen';
import HelpScreen        from './src/screens/HelpScreen';

const Stack = createStackNavigator();

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#0A0A12' }}>
      <NavigationContainer>
        <StatusBar style="light" />
        <Stack.Navigator
          initialRouteName="Home"
          screenOptions={{
            headerShown: false,
            cardStyle: { backgroundColor: '#0A0A12' },
            animationEnabled: true,
          }}
        >
          <Stack.Screen name="Home"        component={HomeScreen} />
          <Stack.Screen name="Call"        component={CallScreen} />
          <Stack.Screen name="OfflineCall" component={OfflineCallScreen} />
          <Stack.Screen name="Help"        component={HelpScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </GestureHandlerRootView>
  );
}
