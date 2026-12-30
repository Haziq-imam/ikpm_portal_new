// Admin's one page besides the calendar: a box for every section. A box opens its page full screen.
import React from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Building2, ClipboardCheck, ClipboardList, Gauge, Settings as Cog, TrendingUp, Users, Wallet, Wrench, type LucideIcon } from 'lucide-react';
import AlignService from './AlignService';
import Clients from './Clients';
import Employees from './Employees';
import Inspections from './Inspections';
import Leads from './Leads';
import MonthlyStatus from './MonthlyStatus';
import MySales from './MySales';
import PcoCosts from './PcoCosts';
import Settings from './Settings';

interface Section { key: string; label: string; about: string; icon: LucideIcon; page: React.ComponentType }

const GROUPS: [string, Section[]][] = [
  ['Sales', [
    { key: 'my-sales', label: 'My sales', about: 'Your own pipeline', icon: TrendingUp, page: MySales },
    { key: 'leads', label: 'Leads', about: 'Shared leads', icon: Users, page: Leads },
    { key: 'clients', label: 'Clients', about: 'Clients and their sites', icon: Building2, page: Clients },
  ]],
  ['Operation', [
    { key: 'align-service', label: 'Align Service', about: 'Plan visits and treatments', icon: Wrench, page: AlignService },
    { key: 'monthly-status', label: 'Monthly Status', about: 'Each branch by month', icon: Gauge, page: MonthlyStatus },
    { key: 'pco-costs', label: 'PCO Costs', about: 'Petrol and other costs', icon: Wallet, page: PcoCosts },
  ]],
  ['Entomologist', [
    { key: 'inspections', label: 'Inspections', about: 'Findings and reports', icon: ClipboardCheck, page: Inspections },
  ]],
  ['Company', [
    { key: 'employees', label: 'Employees', about: 'PCOs and sign-ins', icon: ClipboardList, page: Employees },
    { key: 'settings', label: 'Settings', about: 'Letterhead, wording, access', icon: Cog, page: Settings },
  ]],
];

export default function Manage() {
  const { tab } = useParams();
  const [params] = useSearchParams();

  if (tab) {
    const section = GROUPS.flatMap(([, list]) => list).find((s) => s.key === tab);
    if (!section) return <Navigate to="/manage" replace />;
    const Content = section.page;
    return (
      <>
        {/* An opened client or inspection has its own back button */}
        {!params.get('open') && <Link to="/manage" className="back-link"><ArrowLeft size={15} /> Manage</Link>}
        <Content />
      </>
    );
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Manage</h1>
          <p>Choose what to work on.</p>
        </div>
      </header>
      {GROUPS.map(([group, list]) => (
        <section key={group} className="menu-group">
          <h2 className="section-label">{group}</h2>
          <div className="menu">
            {list.map(({ key, label, about, icon: Icon }) => (
              <Link key={key} to={`/manage/${key}`} className="menu-box">
                <Icon size={20} />
                <strong>{label}</strong>
                <span>{about}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
