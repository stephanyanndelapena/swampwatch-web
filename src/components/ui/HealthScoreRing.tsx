import React from 'react';
import { HealthStatus } from '@/lib/utils/healthScore';

interface HealthScoreRingProps {
    score: number;
    status: HealthStatus;
    color: string;
}

export default function HealthScoreRing({ score, status, color }: HealthScoreRingProps) {
    const size = 160;
    const strokeWidth = 14;
    const radius = (size - strokeWidth) / 2;
    const circumference = radius * 2 * Math.PI;
    const strokeDashoffset = circumference - (score / 100) * circumference;

    return (
        <div className="flex flex-col items-center justify-center">
            <div className="relative" style={{ width: size, height: size }}>
                {/* Background Ring */}
                <svg width={size} height={size} className="transform -rotate-90">
                    <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="transparent"
                        stroke="#f3f4f6" // sw-gray-100
                        strokeWidth={strokeWidth}
                    />
                    {/* Progress Ring */}
                    <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="transparent"
                        stroke={color}
                        strokeWidth={strokeWidth}
                        strokeDasharray={circumference}
                        strokeDashoffset={strokeDashoffset}
                        strokeLinecap="round"
                        className="transition-all duration-1000 ease-out"
                    />
                </svg>
                {/* Text inside ring */}
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-4xl font-bold text-sw-gray-900">{score}</span>
                    <span className="text-xs font-medium text-sw-gray-500 mt-1">/ 100</span>
                </div>
            </div>
            
            <div className="mt-4 text-center">
                <span 
                    className="px-3 py-1 text-xs font-bold rounded-full border"
                    style={{ color: color, borderColor: color, backgroundColor: `${color}1A` }} // 10% opacity bg
                >
                    {status}
                </span>
            </div>
        </div>
    );
}
