import api from './api';

// Company (B2B) pickups: a few named employees of a company (coordinators) can
// book at the company's offices, where the company's own items and rates apply.

export type B2BOffice = { id: string; label: string; fullAddress: string };

export type B2BInfo = { isB2B: boolean; clientName: string | null; offices: B2BOffice[] };

export type OfficeCatalogue = { categories: any[]; isB2B: boolean; clientName: string | null };

const NOT_B2B: B2BInfo = { isB2B: false, clientName: null, offices: [] };

export const b2bService = {
  // Asked each time the booking screen opens: the admin can add or remove a
  // coordinator, or close an office, at any time. Any failure means a normal user.
  getMine: async (): Promise<B2BInfo> => {
    try {
      const res = await api.get('/api/v1/users/b2b');
      const d = res.data?.data ?? res.data;
      if (!d?.isB2B) return NOT_B2B;
      const offices: B2BOffice[] = (Array.isArray(d.addresses) ? d.addresses : [])
        .filter((a: any) => a?.id)
        .map((a: any) => ({ id: String(a.id), label: String(a.label || ''), fullAddress: String(a.fullAddress || '') }));
      return offices.length ? { isB2B: true, clientName: d.clientName ?? null, offices } : NOT_B2B;
    } catch {
      return NOT_B2B;
    }
  },

  // The company's items and rates at one office. isB2B false means the office is
  // no longer valid for this user and the list is the public one.
  getOfficeCatalogue: async (officeId: string): Promise<OfficeCatalogue> => {
    const res = await api.get('/api/v1/catalogue', { params: { clientAddressId: officeId } });
    const body = res.data || {};
    return {
      categories: Array.isArray(body.data) ? body.data : [],
      isB2B: body.meta?.isB2B === true,
      clientName: body.meta?.clientName ?? null,
    };
  },
};

// A booking made at a company office.
export const isOfficeBooking = (booking: any) => !!booking?.b2bClient;
