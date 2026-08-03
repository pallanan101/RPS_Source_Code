import { useAuth } from '../context/AuthContext';

export default function CurrentUser() {
  const { user } = useAuth();

  if (!user) {
    return null;
  }

  const roleStyles = {
    admin: 'bg-red-900/50 text-red-300 border-red-700',
    tech: 'bg-cyan-400 text-black border-cyan-500 shadow-[0_0_10px_rgba(34,211,238,0.6)] font-bold',
    installer: 'bg-amber-900/50 text-amber-300 border-amber-700',
    lineman: 'bg-emerald-900/50 text-emerald-300 border-emerald-700',
    repairman: 'bg-yellow-900/50 text-yellow-300 border-yellow-700',
    staff: 'bg-cyan-900/50 text-cyan-300 border-cyan-700',
    client: 'bg-gray-700 text-gray-300 border-gray-600'
  };

  const style = roleStyles[user.role?.toLowerCase()] || 'bg-gray-700 text-gray-300 border-gray-600';

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2 bg-gray-900/50 p-2 rounded-lg border border-gray-700 shadow-sm">
        <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
        <span className="font-bold text-gray-200 text-sm">{user.username}</span>
        <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-black tracking-wider border ${style}`}>
          {user.role === 'tech' && '🛠️ '}
          {user.role}
        </span>
      </div>
    </div>
  );
}