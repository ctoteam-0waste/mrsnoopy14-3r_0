import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../services/profile', () => ({ profileService: { getProfile: jest.fn(async () => ({ pickupCoins: 2480, rewardCoins: 18600 })) } }));
jest.mock('../services/streak', () => ({ streakService: { getStatus: jest.fn(async () => ({ rewardRate: 50, tier: 'Gold' })) } }));
const mockAddresses = jest.fn();
jest.mock('../services/address', () => ({ addressService: { list: () => mockAddresses() } }));
jest.mock('../utils/alert', () => ({ showAlert: jest.fn() }));
jest.mock('../components/shared/WebFooter', () => ({ WebFooter: () => null }));

import { HaatCheckoutScreen } from '../screens/HaatCheckoutScreen';
import { haatCart } from '../utils/haatCart';
import { haatOrders, haatPayment } from '../services/haat';
import { showAlert } from '../utils/alert';

const home = {
  _id: 'a1', label: 'Home', fullAddress: 'Sector 45, Gurugram, Haryana 122003', houseNo: 'B-204', receiverName: 'A', receiverPhone: '9876543210',
  location: { type: 'Point', coordinates: [77, 28] }, isDefault: true,
};

function open(params: any = {}) {
  const navigation = { navigate: jest.fn(), reset: jest.fn(), goBack: jest.fn(), canGoBack: () => true };
  const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
  render(<SafeAreaProvider initialMetrics={metrics}><NavigationContainer><HaatCheckoutScreen navigation={navigation} route={{ params }} /></NavigationContainer></SafeAreaProvider>);
  return navigation;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  haatCart.clear();
  haatPayment.clear();
  jest.clearAllMocks();
  mockAddresses.mockResolvedValue([home]);
});

describe('checkout', () => {
  it('checks the saved address PIN and adds ₹49 delivery', async () => {
    haatCart.set('bottle', 1);
    open();
    expect(await screen.findByText('We deliver to 122003. Delivery costs ₹49.')).toBeTruthy();
    expect(screen.getByText('₹448')).toBeTruthy();
  });

  it('makes collection free', async () => {
    haatCart.set('bottle', 1);
    open();
    await screen.findByText('We deliver to 122003. Delivery costs ₹49.');
    fireEvent.press(screen.getByLabelText('Collect from our office, Free'));
    await waitFor(() => expect(screen.getByText('Collection from our office')).toBeTruthy());
    expect(screen.queryByText('₹448')).toBeNull();
    expect(screen.getAllByText('₹399').length).toBeGreaterThan(0);
  });

  it('keeps the order button off until the policy box is ticked', async () => {
    haatCart.set('bottle', 1);
    const nav = open();
    await screen.findByText('We deliver to 122003. Delivery costs ₹49.');
    const btn = screen.getByText(/Continue to pay|Place order/);
    fireEvent.press(btn);
    expect(nav.navigate).not.toHaveBeenCalledWith('HaatPay');
    fireEvent.press(screen.getByLabelText('I agree to the Terms and conditions and the Privacy policy'));
    fireEvent.press(screen.getByText(/Continue to pay/));
    expect(nav.navigate).toHaveBeenCalledWith('HaatPay');
    expect(haatPayment.current()?.draft).toMatchObject({ fulfil: 'deliver', deliveryCharge: 49, address: expect.stringContaining('122003') });
    const d = haatPayment.current()!.draft;
    expect(d.pickupCoins / 10 + d.cash).toBe(448);
  });

  it('shows Not enough coins for the laptop and blocks Coins only', async () => {
    open({ buy: 'laptop', qty: 3 });
    await screen.findByText('Refurbished laptop, 14 inch');
    await screen.findByText('We deliver to 122003. Delivery costs ₹49.');
    expect(screen.getByText('Qty 1')).toBeTruthy();
    fireEvent.press(screen.getByText('Coins'));
    expect(await screen.findByText('Not enough coins')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Collect from our office, Free'));
    expect(await screen.findByText('Not enough coins')).toBeTruthy();
    expect(screen.getByText('Not enough coins. Pick Money or Both.')).toBeTruthy();
    fireEvent.press(screen.getByText('Pay the rest in money'));
    await waitFor(() => expect(screen.queryByText('Not enough coins')).toBeNull());
  });

  it('places a coins-only order without the payment screen', async () => {
    haatCart.set('seed', 1);
    const nav = open();
    await screen.findByText('We deliver to 122003. Delivery costs ₹49.');
    fireEvent.press(screen.getByLabelText('Collect from our office, Free'));
    fireEvent.press(screen.getByLabelText('I agree to the Terms and conditions and the Privacy policy'));
    await act(async () => { fireEvent.press(screen.getByText('Place order')); });
    await waitFor(() => expect(nav.reset).toHaveBeenCalled());
    const [order] = await haatOrders.list();
    expect(order).toMatchObject({ fulfil: 'collect', cash: 0, pickupCoins: 1290 });
    expect(haatCart.get()).toEqual([]);
  });

  it('keeps the chosen payment when delivery changes the total', async () => {
    haatCart.set('bottle', 1);
    open();
    await screen.findByText('We deliver to 122003. Delivery costs ₹49.');
    fireEvent.press(screen.getByText('Money'));
    await waitFor(() => expect(screen.getByText('Continue to pay ₹448')).toBeTruthy());
    fireEvent.press(screen.getByLabelText('Collect from our office, Free'));
    await waitFor(() => expect(screen.getByText('Continue to pay ₹399')).toBeTruthy());
  });

  it('asks for an address when delivering without one', async () => {
    mockAddresses.mockResolvedValue([]);
    haatCart.set('tote', 1);
    open();
    await screen.findByText('Add a delivery address');
    fireEvent.press(screen.getByLabelText('I agree to the Terms and conditions and the Privacy policy'));
    fireEvent.press(screen.getByText(/Continue to pay|Place order/));
    expect(showAlert).toHaveBeenCalledWith('Add a delivery address', expect.any(String), expect.any(Array));
    expect(haatPayment.current()).toBeNull();
  });

  it('blocks a sold out item', async () => {
    haatCart.set('tshirt', 1);
    open();
    await screen.findByText('Upcycled cotton T-shirt');
    fireEvent.press(screen.getByLabelText('I agree to the Terms and conditions and the Privacy policy'));
    fireEvent.press(screen.getByText(/Continue to pay|Place order/));
    expect(showAlert).toHaveBeenCalledWith('An item is sold out', expect.any(String));
  });

  it('a typed PIN that is too short is not checked', async () => {
    mockAddresses.mockResolvedValue([{ ...home, fullAddress: 'Sector 45, Gurugram' }]);
    haatCart.set('tote', 1);
    open();
    const box = await screen.findByLabelText('Delivery PIN code');
    fireEvent.changeText(box, '5600');
    expect(screen.getByLabelText('Check PIN code')).toBeDisabled();
    fireEvent.changeText(box, '560001');
    await act(async () => { fireEvent.press(screen.getByLabelText('Check PIN code')); });
    expect(await screen.findByText('We deliver to 560001. Delivery costs ₹49.')).toBeTruthy();
  });
});
