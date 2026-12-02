'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  BookOpen, RefreshCw, ArrowLeft, IndianRupee, TrendingUp,
  TrendingDown, Plus, Filter, Calendar, FileText
} from 'lucide-react';

interface ApiExpense {
  id: string;
  expenseNo: string;
  amount: number;
  expenseDate: string;
  status: string;
  description: string | null;
  paidTo: string | null;
  category: { id: string; name: string } | null;
}

interface DisplayExpense {
  id: string;
  title: string;
  category: string;
  amount: number;
  date: string;
  status: string;
}

function formatExpenseDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, today)) return 'Today';
  if (sameDay(d, yesterday)) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function mapExpense(e: ApiExpense): DisplayExpense {
  return {
    id: e.expenseNo || e.id,
    title: e.description || e.paidTo || 'Expense',
    category: e.category?.name || 'General',
    amount: e.amount || 0,
    date: formatExpenseDate(e.expenseDate),
    status: e.status || 'ACTIVE',
  };
}

export default function HotelAdminAccountsPage() {
  const params = useParams();
  const propertyCode = (params?.propertyCode as string) || '';

  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'LEDGER' | 'EXPENSES'>('LEDGER');
  const [expenses, setExpenses] = useState<DisplayExpense[]>([]);
  const [totalExpenseToday, setTotalExpenseToday] = useState(0);
  const [totalIncomeToday, setTotalIncomeToday] = useState(0);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const todayStr = new Date().toISOString().slice(0, 10);

      const [recentRes, todayRes, revenueRes] = await Promise.all([
        fetch('/api/expenses?limit=10'),
        fetch(`/api/expenses?startDate=${todayStr}&endDate=${todayStr}&limit=200`),
        fetch('/api/hotel/revenue?timeRange=today'),
      ]);

      const recentData = await recentRes.json();
      if (recentData.success && Array.isArray(recentData.data?.expenses)) {
        setExpenses(recentData.data.expenses.map(mapExpense));
      }

      const todayData = await todayRes.json();
      if (todayData.success && Array.isArray(todayData.data?.expenses)) {
        const todayTotal = todayData.data.expenses.reduce(
          (sum: number, e: ApiExpense) => sum + (e.amount || 0),
          0
        );
        setTotalExpenseToday(todayTotal);
      }

      const revenueData = await revenueRes.json();
      if (revenueData.success && revenueData.data?.metrics) {
        setTotalIncomeToday(revenueData.data.metrics.revenueToday || 0);
      }
    } catch (e) {
      console.error('Failed to load accounts data', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const netCashFlow = totalIncomeToday - totalExpenseToday;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link
              href={`/${propertyCode}/hoteladmin`}
              className="text-xs font-bold text-slate-500 hover:text-amber-500 flex items-center gap-1 transition-colors"
            >
              <ArrowLeft size={14} /> Back to Dashboard
            </Link>
          </div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
            <BookOpen className="text-amber-500" size={26} />
            Accounts & Financial Ledger
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cash register, daily expenses, hotel petty cash, and financial vouchers
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('LEDGER')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'LEDGER'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Accounts Overview
          </button>
          <button
            onClick={() => setActiveTab('EXPENSES')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'EXPENSES'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Expense Vouchers
          </button>
          <button
            onClick={fetchData}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-60"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-500/20 shadow-sm">
          <p className="text-[10px] font-black uppercase tracking-wider text-emerald-500">Today's Income</p>
          <div className="flex items-center gap-2 mt-1">
            <TrendingUp size={20} className="text-emerald-500" />
            <p className="text-2xl font-black text-emerald-500">₹{totalIncomeToday.toLocaleString('en-IN')}</p>
          </div>
          <p className="text-[10px] text-slate-400 mt-1">From rooms & dining</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-rose-500/20 shadow-sm">
          <p className="text-[10px] font-black uppercase tracking-wider text-rose-500">Today's Expenses</p>
          <div className="flex items-center gap-2 mt-1">
            <TrendingDown size={20} className="text-rose-500" />
            <p className="text-2xl font-black text-rose-500">₹{totalExpenseToday.toLocaleString('en-IN')}</p>
          </div>
          <p className="text-[10px] text-slate-400 mt-1">Supplies, repairs & groceries</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-blue-500/20 shadow-sm">
          <p className="text-[10px] font-black uppercase tracking-wider text-blue-500">Net Daily Cash Flow</p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            ₹{netCashFlow.toLocaleString('en-IN')}
          </p>
          <p className={`text-[10px] font-bold mt-1 ${netCashFlow >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
            {netCashFlow >= 0 ? '+ positive cash surplus' : '− cash deficit today'}
          </p>
        </div>
      </div>

      {/* Expense List */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">Recent Hotel Expense Vouchers</h2>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
          {expenses.length === 0 && !loading && (
            <div className="p-6 text-center text-xs text-slate-400">No expense vouchers recorded yet.</div>
          )}
          {expenses.map((exp) => (
            <div key={exp.id} className="p-4 flex items-center justify-between">
              <div>
                <span className="font-bold text-slate-900 dark:text-white text-xs block">{exp.title}</span>
                <span className="text-[10px] text-slate-400">
                  {exp.category} · {exp.date} · {exp.id}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-black text-rose-500 text-sm">
                  -₹{exp.amount.toLocaleString('en-IN')}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                    exp.status === 'ACTIVE'
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-slate-500/15 text-slate-500'
                  }`}
                >
                  {exp.status === 'ACTIVE' ? 'PAID' : exp.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
