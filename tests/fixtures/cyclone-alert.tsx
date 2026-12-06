import React from 'react';
import {createRoot} from 'react-dom/client';
import {CycloneAlertView,type AlertResult} from '../../src/CycloneAlerts';
import '../../src/astra.css';

const now=Date.now();
const result:AlertResult={status:'available',checkedAt:new Date(now).toISOString(),alerts:[{
  id:'visual-test',kind:'Cyclonic storm',severity:'Severe',area:'Coastal Andhra Pradesh',
  startsAt:new Date(now-3_600_000).toISOString(),expiresAt:new Date(now+18_000_000).toISOString(),source:'NDMA SACHET',
}]};

createRoot(document.getElementById('root')!).render(<div className="astra-desktop"><main className="astra-app" style={{padding:'90px 28px',background:'linear-gradient(#667987,#233b4a)'}}><CycloneAlertView result={result} city="Rajahmundry"/></main></div>);
