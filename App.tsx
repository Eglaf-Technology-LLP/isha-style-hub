import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Heart, Home, LayoutGrid, Store, User } from 'lucide-react-native';
import { ColorValue, StatusBar, StyleSheet, View } from 'react-native';
import BootSplash from 'react-native-bootsplash';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { tap } from '@/lib/haptics';
import { linking, RootParams, TabParams } from '@/navigation';
import { ConsentGate } from '@/components/ConsentGate';
import { PushPrompt } from '@/components/PushPrompt';
import { SignOutToHome } from '@/components/SignOutToHome';
import { ToastHost } from '@/components/ToastHost';
import { startSession } from '@/lib/auth';
import { syncWishlist } from '@/lib/stores';
import BagScreen from '@/screens/BagScreen';
import BoutiquesScreen from '@/screens/BoutiquesScreen';
import CategoriesScreen from '@/screens/CategoriesScreen';
import CategoryScreen from '@/screens/CategoryScreen';
import HomeScreen from '@/screens/HomeScreen';
import OrderScreen from '@/screens/OrderScreen';
import OrdersScreen from '@/screens/OrdersScreen';
import PasswordScreen from '@/screens/PasswordScreen';
import MyProfileScreen from '@/screens/MyProfileScreen';
import AddressesScreen from '@/screens/AddressesScreen';
import WalletScreen from '@/screens/WalletScreen';
import DeleteAccountScreen from '@/screens/DeleteAccountScreen';
import InvoiceScreen from '@/screens/InvoiceScreen';
import NotificationsScreen from '@/screens/NotificationsScreen';
import LegalScreen from '@/screens/LegalScreen';
import CheckoutScreen from '@/screens/CheckoutScreen';
import ComplaintScreen from '@/screens/ComplaintScreen';
import OrderPlacedScreen from '@/screens/OrderPlacedScreen';
import ProductScreen from '@/screens/ProductScreen';
import ProfileScreen from '@/screens/ProfileScreen';
import SearchScreen from '@/screens/SearchScreen';
import SignInScreen from '@/screens/SignInScreen';
import StoreScreen from '@/screens/StoreScreen';
import WishlistScreen from '@/screens/WishlistScreen';
import { colors, fonts } from '@/theme';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } },
});

// Signed-in state and the account wishlist, from the first frame.
syncWishlist();
startSession();

// The splash (ivory with the app icon) stays until the first page is drawn,
// so there's no blank screen after it: hidden when navigation is ready (its
// first screen mounted, a link or push already read), or after 6 seconds
// whatever happens.
const hideSplash = () => {
  BootSplash.hide({ fade: true }).catch(() => undefined);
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
        component={CategoriesScreen}
        options={{ tabBarIcon: icon(LayoutGrid) }}
      />
      <Tab.Screen
        name="Boutiques"
        component={BoutiquesScreen}
        options={{ tabBarIcon: icon(Store) }}
      />
      <Tab.Screen
        name="Wishlist"
        component={WishlistScreen}
        options={{ tabBarIcon: icon(Heart, true) }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ tabBarIcon: icon(User) }}
      />
    </Tab.Navigator>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar barStyle="dark-content" />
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
            <Stack.Screen name="Product" component={ProductScreen} />
            <Stack.Screen name="Category" component={CategoryScreen} />
            <Stack.Screen name="Store" component={StoreScreen} />
            <Stack.Screen
              name="Search"
              component={SearchScreen}
              options={{ animation: 'fade_from_bottom' }}
            />
            <Stack.Screen
              name="Bag"
              component={BagScreen}
              options={{ animation: 'slide_from_bottom' }}
            />
            <Stack.Screen
              name="SignIn"
              component={SignInScreen}
              options={{ animation: 'slide_from_bottom' }}
            />
            <Stack.Screen name="Orders" component={OrdersScreen} />
            <Stack.Screen name="Order" component={OrderScreen} />
            <Stack.Screen name="Password" component={PasswordScreen} />
            <Stack.Screen name="MyProfile" component={MyProfileScreen} />
            <Stack.Screen name="Addresses" component={AddressesScreen} />
            <Stack.Screen name="Wallet" component={WalletScreen} />
            <Stack.Screen
              name="DeleteAccount"
              component={DeleteAccountScreen}
            />
            <Stack.Screen name="Invoice" component={InvoiceScreen} />
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
            />
            <Stack.Screen name="Legal" component={LegalScreen} />
            <Stack.Screen
              name="Complaint"
              component={ComplaintScreen}
              options={{ animation: 'slide_from_bottom' }}
            />
            <Stack.Screen name="Checkout" component={CheckoutScreen} />
            <Stack.Screen
              name="OrderPlaced"
              component={OrderPlacedScreen}
              options={{ gestureEnabled: false, animation: 'fade' }}
            />
          </Stack.Navigator>
          <ConsentGate />
          <PushPrompt />
          <SignOutToHome />
        </NavigationContainer>
        <ToastHost />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  iconWrap: { alignItems: 'center' },
  marker: {
    position: 'absolute',
    top: -9,
    width: 28,
    height: 2,
    backgroundColor: colors.gold,
  },
});
