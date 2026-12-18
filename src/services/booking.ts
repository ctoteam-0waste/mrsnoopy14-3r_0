import api from './api';
import { extractList } from '../utils/apiList';

export const bookingService = {
  createBooking: async (data: {
    categories: { category: string; subCategory: string; condition?: string; quantity: number }[];
    pickupDate: string;
    timeSlot: string;
    // An office (B2B) booking sends only the receiver; the office gives the address.
    address: {
      fullAddress?: string;
      receiverName?: string;
      receiverPhone?: string;
      location?: {
        type: 'Point';
        coordinates: [number, number];
      };
    };
    clientAddressId?: string;
    specialInstruction?: string;
  }, idempotencyKey?: string) => {
    try {
      const response = await api.post(
        '/api/v1/bookings',
        data,
        idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined,
      );
      return response.data;
    } catch (error) {
      console.error('Create Booking Error:', error);
      throw error;
    }
  },

  getBookingById: async (id: string) => {
    try {
      const response = await api.get(`/api/v1/bookings/${id}`);
      return response.data.data || response.data;
    } catch (error) {
      console.error('Get Booking Error:', error);
      throw error;
    }
  },

  getMyBookings: async () => {
    try {
      const response = await api.get('/api/v1/bookings/my-bookings');
      // Backend has changed this response's shape without notice (array,
      // { data: [...] }, { bookings: [...] }, paginated { data: { docs: [...] } });
      // extractList finds the array in any of them so Orders never blanks or shows empty.
      return extractList(response.data);
    } catch (error) {
      console.error('Get Bookings Error:', error);
      throw error;
    }
  },

  // Every page of my-bookings (20 per page, newest first). Stops when a page adds
  // nothing new, so a backend that ignores `page` can't loop.
  getAllMyBookings: async (maxPages = 50) => {
    const all: any[] = [];
    const seen = new Set<string>();
    for (let page = 1; page <= maxPages; page++) {
      const response = await api.get('/api/v1/bookings/my-bookings', { params: { page } });
      const list = extractList(response.data);
      const fresh = list.filter((b: any) => {
        const id = String(b?._id || b?.id || '');
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      all.push(...fresh);
      if (fresh.length === 0 || list.length < 20) break;
    }
    return all;
  },

  // Items and/or special instructions of a scheduled pickup (PENDING / ASSIGNED,
  // until 1 hour before the slot). Returns the full updated booking.
  updateBooking: async (id: string, body: { categories?: any[]; specialInstruction?: string }) => {
    const response = await api.patch(`/api/v1/bookings/${id}`, body);
    return response.data?.data ?? response.data;
  },

  cancelBooking: async (id: string) => {
    try {
      const response = await api.patch(`/api/v1/bookings/${id}/cancel`);
      return response.data;
    } catch (error) {
      console.error('Cancel Booking Error:', error);
      throw error;
    }
  },

  submitRating: async (bookingId: string, rating: number, comment: string) => {
    try {
      const response = await api.post(`/api/v1/bookings/${bookingId}/rating`, { rating, comment });
      return response.data;
    } catch (error) {
      console.error('Submit Rating Error:', error);
      throw error;
    }
  },
};
