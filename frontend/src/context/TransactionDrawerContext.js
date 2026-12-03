import React, { createContext, useContext, useState, useCallback } from "react";

const TransactionDrawerContext = createContext();

export const TransactionDrawerProvider = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [prefillDefaults, setPrefillDefaults] = useState(null);
  const [dataVersion, setDataVersion] = useState(0);

  const notifyDataChanged = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  const openAddDrawer = useCallback((defaults = null) => {
    setEditingTransaction(null);
    setPrefillDefaults(defaults);
    setIsOpen(true);
  }, []);

  const openEditDrawer = useCallback((transaction) => {
    setPrefillDefaults(null);
    setEditingTransaction(transaction);
    setIsOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    setIsOpen(false);
    setEditingTransaction(null);
    setPrefillDefaults(null);
  }, []);

  return (
    <TransactionDrawerContext.Provider
      value={{
        isOpen,
        editingTransaction,
        prefillDefaults,
        dataVersion,
        notifyDataChanged,
        openAddDrawer,
        openEditDrawer,
        closeDrawer,
      }}
    >
      {children}
    </TransactionDrawerContext.Provider>
  );
};

export const useTransactionDrawer = () => useContext(TransactionDrawerContext);
