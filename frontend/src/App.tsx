import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { useExchangeStore } from './store/useExchangeStore';
import { TradingDashboardPage } from './pages/TradingDashboardPage';
import { TradingTerminalPage } from './pages/TradingTerminalPage';
import { OrderBookPage } from './pages/OrderBookPage';
import { MyOrdersPage } from './pages/MyOrdersPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { TradeHistoryPage } from './pages/TradeHistoryPage';

export const App: React.FC = () => {
  const init = useExchangeStore((s) => s.init);

  useEffect(() => {
    init();
  }, [init]);

  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<TradingDashboardPage />} />
          <Route path="/trade" element={<TradingTerminalPage />} />
          <Route path="/order-book" element={<OrderBookPage />} />
          <Route path="/my-orders" element={<MyOrdersPage />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/trade-history" element={<TradeHistoryPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
};

export default App;
