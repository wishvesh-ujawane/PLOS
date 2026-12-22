import { createContext, useContext } from "react";

/**
 * True inside a sheet whose form is being saved: its controls don't change until
 * there is an answer, so nothing typed meanwhile is lost when the sheet closes.
 */
export const BusyContext = createContext(false);

export const useBusy = () => useContext(BusyContext);
