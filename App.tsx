import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Heart, Home, LayoutGrid, Store, User } from 'lucide-react-native';
import { ColorValue, StatusBar, StyleSheet, View } from 'react-native';
import BootSplash from 'react-native-bootsplash';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { tap } from '@/lib/haptics';
import { linking, RootParams, TabParams } from '@/navigation';
import { ConsentGate } from '@/components/ConsentGate';
import { PushPrompt } from '@/components/PushPrompt';
import { SignOutToHome } from '@/components/SignOutToHome';
import { ToastHost } from '@/components/ToastHost';
import { startSession } from '@/lib/auth';
import { primeHomeFromPhone } from '@/lib/catalog';
import { syncWishlist } from '@/lib/stores';
import HomeScreen from '@/screens/HomeScreen';
import { colors, fonts } from '@/theme';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } },
});

// Signed-in state and the account wishlist, from the first frame.
syncWishlist();
startSession();

// Home's data saved on the phone in the last 12 hours goes in place before
// the first page is drawn, so Home shows at once (src/lib/homeCache.ts,
// client 29 Dec 2026). Read while the splash is up; at most 400 ms, so slow
// storage never holds the app (Home then loads as before).
const homeFromPhone = Promise.race([
  primeHomeFromPhone(queryClient).catch(() => undefined),
  new Promise<void>(resolve => setTimeout(resolve, 400)),
]);

// The splash (ivory with the app icon) stays until the first page is drawn,
// so there's no blank screen after it: hidden when navigation is ready (its
// first screen mounted, a link or push already read), or after 6 seconds
// whatever happens (a safety net only - a slow phone's first page can take
// that long, and hiding earlier would show a blank screen).
//
// To keep it short (user, 30 Nov 2026): only Home is loaded with the app;
// every other screen loads the first time it opens (getComponent below), so
// start-up doesn't run the code of ~25 screens first. And no fade: the page
// is already drawn underneath, so the splash just goes (saves 250 ms).
const hideSplash = () => {
  BootSplash.hide({ fade: false }).catch(() => undefined);
};
setTimeout(hideSplash, 6000);

const Stack = createNativeStackNavigator<RootParams>();
const Tab = createBottomTabNavigator<TabParams>();

const navTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.ivory,
    text: colors.foreground,
    border: colors.border,
  },
};

// Bottom tabs - the same five as the website's phone tab bar. Active tab:
// maroon, with a short antique-gold line on top.
const icon =
  (Icon: typeof Home, fillWhenActive = false) =>
  ({ color, focused }: { color: ColorValue; focused: boolean }) =>
    (
      <View style={styles.iconWrap}>
        {focused ? <View style={styles.marker} /> : null}
        <Icon
          size={22}
          color={color as string}
          strokeWidth={focused ? 2 : 1.6}
          fill={focused && fillWhenActive ? (color as string) : 'transparent'}
        />
      </View>
    );

function Tabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: 'rgba(35,31,26,0.6)',
        tabBarStyle: {
          backgroundColor: colors.ivory,
          borderTopColor: colors.border,
        },
        tabBarLabelStyle: {
          fontFamily: fonts.sansMedium,
          fontSize: 11,
          letterSpacing: 0.3,
        },
        sceneStyle: { backgroundColor: colors.background },
      }}
      screenListeners={{ tabPress: () => tap() }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{ tabBarIcon: icon(Home) }}
      />
      <Tab.Screen
        name="Categories"
        getComponent={() => require('@/screens/CategoriesScreen').default}
        options={{ tabBarIcon: icon(LayoutGrid) }}
      />
      <Tab.Screen
        name="Boutiques"
        getComponent={() => require('@/screens/BoutiquesScreen').default}
        options={{ tabBarIcon: icon(Store) }}
      />
      <Tab.Screen
        name="Wishlist"
        getComponent={() => require('@/screens/WishlistScreen').default}
        options={{ tabBarIcon: icon(Heart, true) }}
      />
      <Tab.Screen
        name="Profile"
        getComponent={() => require('@/screens/ProfileScreen').default}
        options={{ tabBarIcon: icon(User) }}
      />
    </Tab.Navigator>
  );
}

export default function App() {
  const [homeReady, setHomeReady] = useState(false);
  useEffect(() => {
    homeFromPhone.finally(() => setHomeReady(true));
  }, []);

  return (
    // Gestures (photo pinch zoom) need this around the whole app.
    <GestureHandlerRootView style={styles.root}>
      <QueryClientProvider client={queryClient}>
        <SafeAreaProvider>
          <StatusBar barStyle="dark-content" />
          {/* Drawn once Home's saved data is in place (the splash is up
              meanwhile). */}
          {homeReady ? (
            <NavigationContainer
              theme={navTheme}
              linking={linking}
              onReady={hideSplash}
            >
              <Stack.Navigator
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.background },
                  animation: 'slide_from_right',
                }}
              >
                <Stack.Screen name="Tabs" component={Tabs} />
                <Stack.Screen
                  name="Product"
                  getComponent={() =>
                    require('@/screens/ProductScreen').default
                  }
                />
                <Stack.Screen
                  name="Category"
                  getComponent={() =>
                    require('@/screens/CategoryScreen').default
                  }
                />
                <Stack.Screen
                  name="Store"
                  getComponent={() => require('@/screens/StoreScreen').default}
                />
                <Stack.Screen
                  name="Search"
                  getComponent={() => require('@/screens/SearchScreen').default}
                  options={{ animation: 'fade_from_bottom' }}
                />
                <Stack.Screen
                  name="Bag"
                  getComponent={() => require('@/screens/BagScreen').default}
                  options={{ animation: 'slide_from_bottom' }}
                />
                <Stack.Screen
                  name="SignIn"
                  getComponent={() => require('@/screens/SignInScreen').default}
                  options={{ animation: 'slide_from_bottom' }}
                />
                <Stack.Screen
                  name="Orders"
                  getComponent={() => require('@/screens/OrdersScreen').default}
                />
                <Stack.Screen
                  name="Order"
                  getComponent={() => require('@/screens/OrderScreen').default}
                />
                <Stack.Screen
                  name="Password"
                  getComponent={() =>
                    require('@/screens/PasswordScreen').default
                  }
                />
                <Stack.Screen
                  name="MyProfile"
                  getComponent={() =>
                    require('@/screens/MyProfileScreen').default
                  }
                />
                <Stack.Screen
                  name="Addresses"
                  getComponent={() =>
                    require('@/screens/AddressesScreen').default
                  }
                />
                <Stack.Screen
                  name="Wallet"
                  getComponent={() => require('@/screens/WalletScreen').default}
                />
                <Stack.Screen
                  name="DeleteAccount"
                  getComponent={() =>
                    require('@/screens/DeleteAccountScreen').default
                  }
                />
                <Stack.Screen
                  name="Invoice"
                  getComponent={() =>
                    require('@/screens/InvoiceScreen').default
                  }
                />
                <Stack.Screen
                  name="Notifications"
                  getComponent={() =>
                    require('@/screens/NotificationsScreen').default
                  }
                />
                <Stack.Screen
                  name="Legal"
                  getComponent={() => require('@/screens/LegalScreen').default}
                />
                <Stack.Screen
                  name="Complaint"
                  getComponent={() =>
                    require('@/screens/ComplaintScreen').default
                  }
                  options={{ animation: 'slide_from_bottom' }}
                />
                <Stack.Screen
                  name="Checkout"
                  getComponent={() =>
                    require('@/screens/CheckoutScreen').default
                  }
                />
                <Stack.Screen
                  name="OrderPlaced"
                  getComponent={() =>
                    require('@/screens/OrderPlacedScreen').default
                  }
                  options={{ gestureEnabled: false, animation: 'fade' }}
                />
              </Stack.Navigator>
              <ConsentGate />
              <PushPrompt />
              <SignOutToHome />
            </NavigationContainer>
          ) : null}
          <ToastHost />
        </SafeAreaProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  iconWrap: { alignItems: 'center' },
  marker: {
    position: 'absolute',
    top: -9,
    width: 28,
    height: 2,
    backgroundColor: colors.gold,
  },
});
