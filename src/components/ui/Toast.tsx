'use client';

import React, { useState, useEffect, useCallback } from 'react';

type ToastType = 'error' | 'success' | 'info';

interface ToastData {
    id: string;
    type: ToastType;
    message: string;
    exiting?: boolean;
}

let toastListeners: ((toast: ToastData) => void)[] = [];

export function showToast(type: ToastType, message: string) {
    const toast: ToastData = {
        id: Date.now().toString() + Math.random().toString(36).slice(2),
        type,
        message,
    };
    toastListeners.forEach((listener) => listener(toast));
}

const iconMap: Record<ToastType, React.ReactNode> = {
    error: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
        </svg>
    ),
    success: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
    ),
    info: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
    ),
};

const colorMap: Record<ToastType, string> = {
    error: 'bg-red-50 border-sw-error text-sw-error',
    success: 'bg-green-50 border-sw-success text-sw-success',
    info: 'bg-blue-50 border-sw-info text-sw-info',
};

export default function ToastContainer() {
    const [toasts, setToasts] = useState<ToastData[]>([]);

    const addToast = useCallback((toast: ToastData) => {
        setToasts((prev) => [...prev, toast]);

        // Auto-dismiss after 5s
        setTimeout(() => {
            setToasts((prev) =>
                prev.map((t) => (t.id === toast.id ? { ...t, exiting: true } : t))
            );
            setTimeout(() => {
                setToasts((prev) => prev.filter((t) => t.id !== toast.id));
            }, 300);
        }, 5000);
    }, []);

    useEffect(() => {
        toastListeners.push(addToast);
        return () => {
            toastListeners = toastListeners.filter((l) => l !== addToast);
        };
    }, [addToast]);

    const dismiss = (id: string) => {
        setToasts((prev) =>
            prev.map((t) => (t.id === id ? { ...t, exiting: true } : t))
        );
        setTimeout(() => {
            setToasts((prev) => prev.filter((t) => t.id !== id));
        }, 300);
    };

    if (toasts.length === 0) return null;

    return (
        <div className="fixed top-4 right-4 z-50 flex flex-col gap-3 max-w-sm w-full">
            {toasts.map((toast) => (
                <div
                    key={toast.id}
                    className={`
                        flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg
                        ${colorMap[toast.type]}
                        ${toast.exiting ? 'animate-toast-out' : 'animate-toast-in'}
                    `}
                    role="alert"
                >
                    <span className="flex-shrink-0 mt-0.5">{iconMap[toast.type]}</span>
                    <p className="text-sm font-medium flex-1">{toast.message}</p>
                    <button
                        onClick={() => dismiss(toast.id)}
                        className="flex-shrink-0 opacity-60 hover:opacity-100 transition-opacity"
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18" />
                            <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                    </button>
                </div>
            ))}
        </div>
    );
}
