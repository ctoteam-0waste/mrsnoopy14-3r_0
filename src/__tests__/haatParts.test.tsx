import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, screen, renderHook } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

const mockSpeech = { missing: false };
const mockNative = {
  start: jest.fn(), stop: jest.fn(), abort: jest.fn(),
  isRecognitionAvailable: jest.fn(() => true),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  addListener: jest.fn((_name: string, _cb: (e: any) => void) => ({ remove: jest.fn() })),
};
jest.mock('expo-speech-recognition', () => ({
  get ExpoSpeechRecognitionModule() {
    if (mockSpeech.missing) throw new Error('Cannot find native module ExpoSpeechRecognition');
    return mockNative;
  },
}));

import { haatCart } from '../utils/haatCart';
import { messageSource } from '../utils/haatTrack';
import { useVoiceSearch, voiceErrorState } from '../utils/voiceSearch';
import { haatOrders, haatPayment } from '../services/haat';
import { completeOrder } from '../screens/HaatPaymentScreen';
import { CoinStepper } from '../components/haat/HaatUI';

beforeEach(async () => { await AsyncStorage.clear(); haatCart.clear(); haatPayment.clear(); });

describe('cart limits', () => {
  it('caps a laptop at 1 and other items at 9', () => {
    haatCart.set('laptop', 3);
    haatCart.set('tote', 20);
    expect(haatCart.qty('laptop')).toBe(1);
    expect(haatCart.qty('tote')).toBe(9);
  });
  it('removes a line at 0 and gives it back for Undo', () => {
    haatCart.set('tote', 2);
    const removed = haatCart.set('tote', 0);
    expect(haatCart.qty('tote')).toBe(0);
    expect(removed?.line).toEqual({ id: 'tote', qty: 2 });
  });
});

describe('message links', () => {
  it('only counts push, email and sms', () => {
    expect(messageSource('email')).toBe('email');
    expect(messageSource('push')).toBe('push');
    expect(messageSource('sms')).toBe('sms');
    expect(messageSource('google')).toBeNull();
    expect(messageSource(undefined)).toBeNull();
  });
});

describe('voice errors', () => {
  it('maps speech errors to the right message', () => {
    expect(voiceErrorState('not-allowed')).toBe('denied');
    expect(voiceErrorState('service-not-allowed')).toBe('denied');
    expect(voiceErrorState('no-speech')).toBe('not-understood');
    expect(voiceErrorState('speech-timeout')).toBe('not-understood');
    expect(voiceErrorState('aborted')).toBe('idle');
    expect(voiceErrorState('network')).toBe('error');
    expect(voiceErrorState(undefined)).toBe('error');
  });
});

describe('placing an order after payment', () => {
  it('saves the order, empties the cart and opens Order placed', async () => {
    haatCart.set('tote', 1);
    const navigation = { reset: jest.fn() };
    await completeOrder({ lines: [{ id: 'tote', qty: 1 }], pickupCoins: 0, rewardCoins: 0, cash: 198, cashMethod: 'upi', fulfil: 'deliver', deliveryCharge: 49 }, true, navigation);
    const [order] = await haatOrders.list();
    expect(order.cash).toBe(198);
    expect(haatCart.get()).toEqual([]);
    expect(navigation.reset).toHaveBeenCalledWith(expect.objectContaining({ routes: [expect.anything(), { name: 'HaatOrders', params: { placed: order.id } }] }));
  });
  it('leaves the cart alone for Buy now', async () => {
    haatCart.set('seed', 2);
    await completeOrder({ lines: [{ id: 'tote', qty: 1 }], pickupCoins: 1490, rewardCoins: 0, cash: 0 }, false, { reset: jest.fn() });
    expect(haatCart.qty('seed')).toBe(2);
  });
});

describe('CoinStepper', () => {
  const setup = (value: number, max = 2480, step = 10) => {
    const onChange = jest.fn();
    render(<CoinStepper value={value} max={max} step={step} label="pickup coins" onChange={onChange} />);
    return onChange;
  };
  it('snaps a typed amount down to the step', () => {
    const onChange = setup(0);
    const box = screen.getByLabelText('pickup coins, type an amount');
    fireEvent.changeText(box, '1234');
    fireEvent(box, 'blur');
    expect(onChange).toHaveBeenLastCalledWith(1230);
  });
  it('never goes above the max', () => {
    const onChange = setup(0, 500);
    const box = screen.getByLabelText('pickup coins, type an amount');
    fireEvent.changeText(box, '99999');
    fireEvent(box, 'submitEditing');
    expect(onChange).toHaveBeenLastCalledWith(500);
  });
  it('treats letters or an empty box as 0', () => {
    const onChange = setup(300);
    const box = screen.getByLabelText('pickup coins, type an amount');
    fireEvent.changeText(box, 'abc');
    fireEvent(box, 'blur');
    expect(onChange).toHaveBeenLastCalledWith(0);
  });
  it('plus and minus move one step and stop at the ends', () => {
    const onChange = setup(1240);
    fireEvent.press(screen.getByLabelText('10 more pickup coins'));
    expect(onChange).toHaveBeenLastCalledWith(1250);
    fireEvent.press(screen.getByLabelText('10 fewer pickup coins'));
    expect(onChange).toHaveBeenLastCalledWith(1230);
  });
  it('uses the tier step for reward coins', () => {
    const onChange = setup(0, 18600, 50);
    const box = screen.getByLabelText('pickup coins, type an amount');
    fireEvent.changeText(box, '1234');
    fireEvent(box, 'blur');
    expect(onChange).toHaveBeenLastCalledWith(1200);
  });
});

describe('voice search on phones', () => {
  const listeners: Record<string, (e: any) => void> = {};
  const native = mockNative;
  beforeEach(() => { mockSpeech.missing = false; jest.clearAllMocks(); native.requestPermissionsAsync.mockResolvedValue({ granted: true }); });

  it('is offered on iOS and Android when the module is in the build', () => {
    expect(Platform.OS).not.toBe('web');
    const { result } = renderHook(() => useVoiceSearch(jest.fn()));
    expect(result.current.supported).toBe(true);
  });

  it('listens in Indian English, shows live text and searches when speech ends', async () => {
    native.addListener.mockImplementation((name: string, cb: (e: any) => void) => { listeners[name] = cb; return { remove: jest.fn() }; });
    const onResult = jest.fn();
    const { result } = renderHook(() => useVoiceSearch(onResult));
    await act(async () => { result.current.start(); });
    expect(native.start).toHaveBeenCalledWith(expect.objectContaining({ lang: 'en-IN', interimResults: true }));
    expect(result.current.state).toBe('listening');
    act(() => { listeners.result({ results: [{ transcript: 'steel bottle ' }] }); });
    expect(result.current.live).toBe('steel bottle');
    act(() => { listeners.end({}); });
    expect(onResult).toHaveBeenCalledWith('steel bottle');
    expect(result.current.state).toBe('idle');
  });

  it('says it did not catch anything when speech ends empty', async () => {
    native.addListener.mockImplementation((name: string, cb: (e: any) => void) => { listeners[name] = cb; return { remove: jest.fn() }; });
    const { result } = renderHook(() => useVoiceSearch(jest.fn()));
    await act(async () => { result.current.start(); });
    act(() => { listeners.end({}); });
    expect(result.current.state).toBe('not-understood');
  });

  it('shows the permission message when the mic is refused, without starting', async () => {
    native.requestPermissionsAsync.mockResolvedValueOnce({ granted: false });
    const { result } = renderHook(() => useVoiceSearch(jest.fn()));
    await act(async () => { result.current.start(); });
    expect(result.current.state).toBe('denied');
    expect(native.start).not.toHaveBeenCalled();
  });

  it('shows an error state when the recognizer fails', async () => {
    native.addListener.mockImplementation((name: string, cb: (e: any) => void) => { listeners[name] = cb; return { remove: jest.fn() }; });
    const { result } = renderHook(() => useVoiceSearch(jest.fn()));
    await act(async () => { result.current.start(); });
    act(() => { listeners.error({ error: 'network' }); listeners.end({}); });
    expect(result.current.state).toBe('error');
  });

  it('hides the mic when the build has no speech module', () => {
    mockSpeech.missing = true;
    const { result } = renderHook(() => useVoiceSearch(jest.fn()));
    expect(result.current.supported).toBe(false);
  });
});
