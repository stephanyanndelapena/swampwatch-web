import { ReactNode } from 'react';
import { ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';

interface StatCardProps {
    title: string;
    value: string | number;
    change?: number; // percentage
    icon: ReactNode;
    progressColor?: string; // Tailwind color class e.g., 'bg-blue-500'
    progressValue?: number; // 0 to 100
}

export default function StatCard({ title, value, change, icon, progressColor = 'bg-sw-primary', progressValue }: StatCardProps) {
    const isPositive = change !== undefined && change > 0;
    const isNegative = change !== undefined && change < 0;

    return (
        <div className="bg-white rounded-xl shadow-sm border border-sw-gray-100 p-5 flex flex-col justify-between h-full">
            <div className="flex justify-between items-start mb-4">
                <div className="p-2 rounded-lg bg-sw-gray-50 text-sw-gray-600">
                    {icon}
                </div>
                {change !== undefined && (
                    <div className={`flex items-center text-xs font-medium px-2 py-1 rounded-full ${isPositive ? 'text-green-700 bg-green-50' : isNegative ? 'text-red-700 bg-red-50' : 'text-gray-600 bg-gray-50'}`}>
                        {isPositive ? <ArrowUpRight className="w-3 h-3 mr-1" /> : isNegative ? <ArrowDownRight className="w-3 h-3 mr-1" /> : <Minus className="w-3 h-3 mr-1" />}
                        {Math.abs(change).toFixed(1)}%
                    </div>
                )}
            </div>

            <div>
                <h3 className="text-sw-gray-500 text-sm font-medium mb-1">{title}</h3>
                <div className="text-2xl font-bold text-sw-gray-900">{value}</div>
            </div>

            {progressValue !== undefined && (
                <div className="mt-4 w-full bg-sw-gray-100 rounded-full h-1.5 overflow-hidden">
                    <div 
                        className={`h-1.5 rounded-full ${progressColor} transition-all duration-1000 ease-out`} 
                        style={{ width: `${Math.max(0, Math.min(100, progressValue))}%` }}
                    />
                </div>
            )}
        </div>
    );
}
