import { create } from "zustand";

interface GrFloorState {
  selectedSessionBookingId: string;
  selectedOffLoadBookingId: string;
  setSelectedSessionBookingId: (id: string) => void;
  setSelectedOffLoadBookingId: (id: string) => void;
  syncValidBookingIds: (validIds: string[]) => void;
  resetSelections: () => void;
}

export const useGrFloorStore = create<GrFloorState>((set) => ({
  selectedSessionBookingId: "",
  selectedOffLoadBookingId: "",
  setSelectedSessionBookingId: (id) => set({ selectedSessionBookingId: id }),
  setSelectedOffLoadBookingId: (id) => set({ selectedOffLoadBookingId: id }),
  syncValidBookingIds: (validIds) =>
    set((state) => {
      const validSet = new Set(validIds);
      const nextSession =
        state.selectedSessionBookingId && !validSet.has(state.selectedSessionBookingId)
          ? ""
          : state.selectedSessionBookingId;
      const nextOffLoad =
        state.selectedOffLoadBookingId && !validSet.has(state.selectedOffLoadBookingId)
          ? ""
          : state.selectedOffLoadBookingId;
      if (
        nextSession === state.selectedSessionBookingId &&
        nextOffLoad === state.selectedOffLoadBookingId
      ) {
        return state;
      }
      return {
        selectedSessionBookingId: nextSession,
        selectedOffLoadBookingId: nextOffLoad,
      };
    }),
  resetSelections: () =>
    set({ selectedSessionBookingId: "", selectedOffLoadBookingId: "" }),
}));
