import React, { useState, useEffect } from 'react';
import { SaleUser } from '../types';
import { getSalesUsers, saveSalesUsers } from '../constants/sales';
import { Plus, Edit2, Trash2, X, Check, Eye, EyeOff } from 'lucide-react';

export const UserManager: React.FC = () => {
  const [users, setUsers] = useState<SaleUser[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<SaleUser>>({});
  const [showPassword, setShowPassword] = useState<Record<string, boolean>>({});

  useEffect(() => {
    getSalesUsers().then(setUsers);
  }, []);

  const handleSave = async () => {
    if (!editForm.id || !editForm.name) return;
    
    let newUsers = [...users];
    const exists = newUsers.findIndex(u => u.id === editingId);
    
    if (exists >= 0) {
      newUsers[exists] = { ...newUsers[exists], ...editForm } as SaleUser;
    } else {
      if (newUsers.some(u => u.id === editForm.id)) {
        alert("User ID already exists");
        return;
      }
      newUsers.push(editForm as SaleUser);
    }
    
    setUsers(newUsers);
    await saveSalesUsers(newUsers);
    setEditingId(null);
    setEditForm({});
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this user?')) return;
    const newUsers = users.filter(u => u.id !== id);
    setUsers(newUsers);
    saveSalesUsers(newUsers);
  };

  const startEdit = (user: SaleUser) => {
    setEditingId(user.id);
    setEditForm({ ...user });
  };

  const startAdd = () => {
    setEditingId('NEW');
    setEditForm({ id: '', name: '', password: '' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm({});
  };

  const togglePassword = (id: string) => {
    setShowPassword(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-8 h-full">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <div>
            <h2 className="text-2xl font-bold font-display text-slate-900 tracking-tight">User Management</h2>
            <p className="text-sm text-slate-500 mt-1">Manage sales staff accounts and system access</p>
          </div>
          <button
            onClick={startAdd}
            className="flex items-center gap-2 bg-slate-900 text-white px-5 py-2.5 rounded-xl font-bold text-sm hover:bg-slate-800 transition-colors shadow-sm"
          >
            <Plus size={16} />
            <span>Add User</span>
          </button>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              <tr>
                <th className="px-6 py-4 border-b border-slate-200">ID / Username</th>
                <th className="px-6 py-4 border-b border-slate-200">Display Name</th>
                <th className="px-6 py-4 border-b border-slate-200">Password</th>
                <th className="px-6 py-4 border-b border-slate-200">Role</th>
                <th className="px-6 py-4 border-b border-slate-200 w-32 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50/50 transition-colors">
                  {editingId === user.id ? (
                    <>
                      <td className="px-6 py-4">
                        <input
                          type="text"
                          value={editForm.id || ''}
                          onChange={e => setEditForm({ ...editForm, id: e.target.value })}
                          className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 outline-none focus:border-slate-500"
                          disabled={editingId !== 'NEW'}
                          placeholder="Unique ID"
                        />
                      </td>
                      <td className="px-6 py-4">
                        <input
                          type="text"
                          value={editForm.name || ''}
                          onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                          className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 outline-none focus:border-slate-500"
                          placeholder="Display Name"
                        />
                      </td>
                      <td className="px-6 py-4">
                        <input
                          type="text"
                          value={editForm.password || ''}
                          onChange={e => setEditForm({ ...editForm, password: e.target.value })}
                          className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 outline-none focus:border-slate-500"
                          placeholder="Password"
                        />
                      </td>
                      <td className="px-6 py-4 flex gap-4">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!!editForm.isAdmin}
                            onChange={e => setEditForm({ ...editForm, isAdmin: e.target.checked })}
                            className="w-4 h-4 text-slate-900 border-slate-300 rounded focus:ring-slate-900"
                          />
                          <span className="text-sm font-bold text-slate-700">Admin</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!!editForm.isAgency}
                            onChange={e => setEditForm({ ...editForm, isAgency: e.target.checked })}
                            className="w-4 h-4 text-slate-900 border-slate-300 rounded focus:ring-slate-900"
                          />
                          <span className="text-sm font-bold text-slate-700">Agency</span>
                        </label>
                      </td>
                      <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                        <button onClick={handleSave} className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors">
                          <Check size={16} />
                        </button>
                        <button onClick={cancelEdit} className="p-2 text-slate-400 hover:bg-slate-100 rounded-lg transition-colors">
                          <X size={16} />
                        </button>
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="px-6 py-4 font-mono text-xs font-bold text-slate-700">{user.id}</td>
                      <td className="px-6 py-4 font-bold text-sm text-slate-900">{user.name}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2 group cursor-pointer w-fit" onClick={() => togglePassword(user.id)}>
                          <span className="font-mono text-xs text-slate-500 select-none">
                            {showPassword[user.id] ? (user.password || '---') : '••••••'}
                          </span>
                          <span className="text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity">
                            {showPassword[user.id] ? <EyeOff size={14} /> : <Eye size={14} />}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded text-[10px] font-black uppercase tracking-wider ${user.isAdmin ? 'bg-purple-100 text-purple-700' : user.isAgency ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
                          {user.isAdmin ? 'Admin' : user.isAgency ? 'Agency' : 'Sale'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap opacity-0 group-hover:opacity-100 md:opacity-100">
                        <button onClick={() => startEdit(user)} className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors">
                          <Edit2 size={16} />
                        </button>
                        <button onClick={() => handleDelete(user.id)} className="p-2 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors">
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
              {editingId === 'NEW' && (
                <tr className="bg-slate-50/80">
                  <td className="px-6 py-4">
                    <input
                      type="text"
                      value={editForm.id || ''}
                      onChange={e => setEditForm({ ...editForm, id: e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '') })}
                      className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 outline-none focus:border-slate-500"
                      placeholder="username"
                    />
                  </td>
                  <td className="px-6 py-4">
                    <input
                      type="text"
                      value={editForm.name || ''}
                      onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                      className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 outline-none focus:border-slate-500"
                      placeholder="Display Name"
                    />
                  </td>
                  <td className="px-6 py-4">
                    <input
                      type="text"
                      value={editForm.password || ''}
                      onChange={e => setEditForm({ ...editForm, password: e.target.value })}
                      className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 outline-none focus:border-slate-500"
                      placeholder="Password"
                    />
                  </td>
                  <td className="px-6 py-4 flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!editForm.isAdmin}
                        onChange={e => setEditForm({ ...editForm, isAdmin: e.target.checked })}
                        className="w-4 h-4 text-slate-900 border-slate-300 rounded focus:ring-slate-900"
                      />
                      <span className="text-sm font-bold text-slate-700">Admin</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!!editForm.isAgency}
                        onChange={e => setEditForm({ ...editForm, isAgency: e.target.checked })}
                        className="w-4 h-4 text-slate-900 border-slate-300 rounded focus:ring-slate-900"
                      />
                      <span className="text-sm font-bold text-slate-700">Agency</span>
                    </label>
                  </td>
                  <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                    <button onClick={handleSave} className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors">
                      <Check size={16} />
                    </button>
                    <button onClick={cancelEdit} className="p-2 text-slate-400 hover:bg-slate-100 rounded-lg transition-colors">
                      <X size={16} />
                    </button>
                  </td>
                </tr>
              )}
              {users.length === 0 && editingId !== 'NEW' && (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-sm text-slate-400">
                    No users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
