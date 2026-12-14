'use client';
import { useEffect, useState } from 'react';
import api from '@/services/api';
import axios from 'axios';

interface Customer {
    id: number;
    name: string;
    phone: string;
    email: string;
    address: string;
    latitude: number;
    longitude: number;
    role: string;
    subRole: string;
}

interface Orders {
    id: number;
    customer: Customer;
    totalPrice: number;
    deliveryNotes: string;
    deliveryAddressLine: string;
    status: string;
    deliveryPartnerId: number | null;
    orderDate: string;
    packedAt: string;
    claimedAt: string;
    deliveredAt: string;
}

const DriverClaims = () => {
    const [isTableLoading, setIsTableLoading] = useState(true);
    const [orders, setOrders] = useState<Orders[]>([]);
    const [refreshTrigger, setRefreshTrigger] = useState(0);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
        const fetchOrders = async () => {
            setIsTableLoading(true);
            setErrorMsg(null);
            try {
                const res = await api.get('/admin/orders/my-active-jobs');
                setOrders(res.data);
            } catch (error) {
                console.error('Error fetching my orders:', error);
                const message = axios.isAxiosError(error)
                    ? error.response?.data?.error || error.message
                    : 'Failed to load claimed orders.';
                setErrorMsg(message);
            } finally {
                setIsTableLoading(false);
            }
        };

        fetchOrders();
    }, [refreshTrigger]);

    const handleStatusUpdate = async (id: number) => {
        // 🌟 1. DEFENSIVE SECURITY GUARD: Prompts the user BEFORE hitting the network thread
        const userConfirmed = confirm(`Are you sure you want to mark Order #${id} as DELIVERED?`);

        // If the operator clicks "Cancel", this condition triggers and breaks out of the function entirely!
        if (!userConfirmed) {
            console.log(`Action aborted by operator for Order #${id}.`);
            return;
        }
        setErrorMsg(null);
        try {
            await api.patch(`/admin/orders/${id}/delivered`);
            setRefreshTrigger((prev) => prev + 1);
        } catch (error) {
            console.error('Failed to mark order as delivered:', error);
            const message = axios.isAxiosError(error)
                ? error.response?.data?.error || error.message
                : 'Unable to reach the server. Please check your connection.';
            setErrorMsg(message);
        }
    };

    return (
        <div className="min-h-screen bg-gray-100 p-4">
            <div className="max-w-7xl mx-auto bg-white shadow-md rounded-lg p-6">
                {/* 🌟 THE FIX: This new parent flex row handles the horizontal distribution! */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-4">
                    {/* Left Side: Title & Live Quantity Counter Badge */}
                    <div className="flex items-center space-x-3">
                        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                            Orders Claimed
                        </h1>
                        <span className="inline-flex items-center justify-center bg-slate-100 text-slate-700 font-bold font-mono text-xs px-2.5 py-0.5 rounded-full border border-slate-200">
                            {orders.length}
                        </span>
                    </div>

                    {/* Right Side: Manual Force Refresh Button Action Box */}
                    <button
                        onClick={() => setRefreshTrigger((prev) => prev + 1)}
                        className="inline-flex items-center space-x-2 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-50 hover:border-slate-300 transition active:scale-95 shadow-sm"
                    >
                        {/* Clean visual anchor loop icon using universal text characters */}
                        <span className="text-sm font-normal text-slate-400">🔄</span>
                        <span>Refresh Now</span>
                    </button>
                </div>

                {errorMsg && (
                    <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center justify-between">
                        <span>⚠️ {errorMsg}</span>
                        <button
                            onClick={() => setErrorMsg(null)}
                            className="text-red-500 hover:text-red-700 font-bold ml-4"
                        >
                            ✕
                        </button>
                    </div>
                )}

                {/* 1. Main Table Wrapper with horizontal scrolling guardrail */}
                <div className="w-full max-h-[500px] overflow-auto border border-slate-200 rounded-2xl bg-white shadow-sm mt-4">
                    <table className="w-full text-left border-collapse text-sm">
                        {/* 2. Semantic Table Header Column Labels */}
                        <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                            <tr>
                                <th className="p-4 bg-slate-50">Order ID</th>
                                <th className="p-4 bg-slate-50">Customer</th>
                                <th className="p-4 bg-slate-50">Address</th>
                                <th className="p-4 bg-slate-50">Delivery Notes</th>
                                <th className="p-4 bg-slate-50">Total Price ₹</th>
                                <th className="p-4 bg-slate-50 text-center">Status</th>
                                <th className="p-4 bg-slate-50 text-center">Actions</th>
                            </tr>
                        </thead>

                        {/* 3. Paginated & Filtered Data Rows */}
                        <tbody className="divide-y divide-slate-100 text-slate-700">
                            {/* 🌟 THE ARCHITECTURAL GUARD: If your filtered search contains items, render them! */}
                            {/* 🎯 THE SEPARATION OF CONCERNS: The skeleton listens to tableLoading! */}
                            {isTableLoading ? (
                                <TableSkeleton />
                            ) : (
                                orders.map((order) => (
                                    <tr
                                        key={order.id}
                                        className="hover:bg-slate-50/50 transition-colors animate-fadeIn"
                                    >
                                        {/* Order ID Badge Column */}
                                        <td className="p-4 font-mono font-bold text-xs text-slate-900">
                                            #{order.id}
                                        </td>

                                        {/* Customer Profile Column */}
                                        <td className="p-4 font-medium text-slate-900">
                                            {order.customer.name}
                                        </td>

                                        {/* Physical Delivery Address Column */}
                                        <td
                                            className="p-4 max-w-xs truncate"
                                            title={
                                                order.deliveryAddressLine || 'No address provided'
                                            }
                                        >
                                            {order.deliveryAddressLine || '—'}
                                        </td>

                                        {/* Special Dispatch Delivery Notes Column */}
                                        <td
                                            className="p-4 italic text-slate-400 max-w-xs truncate"
                                            title={order.deliveryNotes || 'No notes'}
                                        >
                                            {order.deliveryNotes || '—'}
                                        </td>

                                        {/* Currency Pricing Column */}
                                        <td className="p-4 font-semibold text-slate-900">
                                            ₹{Number(order.totalPrice).toFixed(2)}
                                        </td>

                                        <td className="p-4 font-medium text-slate-900">
                                            {order.status}
                                        </td>

                                        {/* Status Action Button Column */}
                                        <td className="p-4 text-center">
                                            <button
                                                className="px-2.5 py-1 text-[10px] font-black uppercase tracking-widest rounded-full bg-amber-50 text-amber-700 hover:bg-amber-100 transition"
                                                onClick={() => handleStatusUpdate(order.id)}
                                            >
                                                DELIVERED
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default DriverClaims;

// 🌟 SKELETON COMPONENT SUB-MODULE (Pasted safely right at the bottom of the same file!)
function TableSkeleton() {
    return Array.from({ length: 3 }).map((_, idx) => (
        <tr key={`skeleton-row-${idx}`} className="animate-pulse">
            <td className="p-4">
                <div className="h-4 w-12 bg-slate-200 rounded-md"></div>
            </td>
            <td className="p-4">
                <div className="h-4 w-28 bg-slate-200 rounded-md"></div>
            </td>
            <td className="p-4">
                <div className="h-4 w-48 bg-slate-200 rounded-md"></div>
            </td>
            <td className="p-4">
                <div className="h-4 w-32 bg-slate-200 rounded-md"></div>
            </td>
            <td className="p-4">
                <div className="h-4 w-16 bg-slate-200 rounded-md"></div>
            </td>
            <td className="p-4">
                <div className="h-4 w-16 bg-slate-200 rounded-md"></div>
            </td>
            <td className="p-4 flex justify-center">
                <div className="h-6 w-24 bg-slate-200 rounded-full"></div>
            </td>
        </tr>
    ));
}
