import React, { createContext, useContext, useState, useEffect } from "react";

interface CurrencyContextType {
  exchangeRate: number;
  currency: "UGX" | "USD";
  loading: boolean;
  toggleCurrency: () => void;
  formatUgx: (ugxAmount: number) => string;
  formatAltCurrency: (ugxAmount: number) => string;
}

const DEFAULT_EXCHANGE_RATE = 3700;

const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [exchangeRate, setExchangeRate] = useState<number>(DEFAULT_EXCHANGE_RATE);
  const [currency, setCurrency] = useState<"UGX" | "USD">("UGX");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();

    const fetchRate = async () => {
      try {
        const res = await fetch("https://open.er-api.com/v6/latest/USD", {
          signal: controller.signal,
        });
        const data = await res.json();
        if (isMounted && data?.rates?.UGX && Number(data.rates.UGX) > 0) {
          setExchangeRate(Number(data.rates.UGX));
        }
      } catch (error) {
        if ((error as { name?: string })?.name !== "AbortError") {
          console.error("Failed to fetch exchange rate, using fallback.", error);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchRate();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, []);

  const toggleCurrency = () => {
    setCurrency((prev) => (prev === "UGX" ? "USD" : "UGX"));
  };

  const safeRate = exchangeRate > 0 ? exchangeRate : DEFAULT_EXCHANGE_RATE;

  /**
   * Formats a UGX base amount in the currently active display currency (UGX or USD).
   */
  const formatUgx = (ugxAmount: number): string => {
    const safeAmount = Number.isFinite(ugxAmount) ? ugxAmount : 0;
    if (currency === "UGX") {
      return `UGX ${Math.round(safeAmount).toLocaleString()}`;
    }
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeAmount / safeRate);
  };

  /**
   * Formats a UGX base amount in the secondary currency opposite the active display currency.
   */
  const formatAltCurrency = (ugxAmount: number): string => {
    const safeAmount = Number.isFinite(ugxAmount) ? ugxAmount : 0;
    if (currency === "UGX") {
      return `USD $${(safeAmount / safeRate).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }
    return `UGX ${Math.round(safeAmount).toLocaleString()}`;
  };

  return (
    <CurrencyContext.Provider
      value={{
        exchangeRate: safeRate,
        currency,
        loading,
        toggleCurrency,
        formatUgx,
        formatAltCurrency,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error("useCurrency must be used within a CurrencyProvider");
  return context;
};
