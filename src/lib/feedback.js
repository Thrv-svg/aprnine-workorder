import { createContext, useContext } from 'react';

// toast.success(text) / toast.error(text)
export const ToastContext = createContext({ success: () => {}, error: () => {} });
export const useToast = () => useContext(ToastContext);

// await dialog.confirm({...}) -> true/false, await dialog.askText({...}) -> teks atau null
export const DialogContext = createContext({
  confirm: async () => false,
  askText: async () => null,
});
export const useDialog = () => useContext(DialogContext);
