import React from 'react';

export default function SkeletonLoader({ className = '' }: { className?: string }) {
    return (
        <div className={`animate-pulse bg-sw-gray-200 rounded-xl ${className}`}></div>
    );
}
