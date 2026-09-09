import React, { useState, useEffect } from 'react';
import { X, Search, ShieldAlert, UserCheck } from 'lucide-react';
import { getQuotations, QuotationData } from '../services/api';
import { SaleUser, Room } from '../types';
import { QuotationModal } from './QuotationModal';

interface QuotationListModalProps {
  onClose: () => void;
  saleUser?: SaleUser | null;
  allRooms?: Room[];
}

export const QuotationListModal: React.FC<QuotationListModalProps> = ({ onClose, saleUser, allRooms }) => {

  const [quotations, setQuotations] = useState<QuotationData[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedQuotation, setSelectedQuotation] = useState<QuotationData | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      const data = await getQuotations();
      
      let list = data.reverse();

      // STRICT AGENCY PRIVACY FILTERING:
      // If user is an agency, they must ONLY see their own quotations.
      if (saleUser && saleUser.isAgency && !saleUser.isAdmin) {
        const uId = (saleUser.id || '').toLowerCase().trim();
        const uName = (saleUser.name || '').toLowerCase().trim();

        list = list.filter((q: any) => {
          const qAgency = (q.Agency || '').toLowerCase().trim();
          const qSales = (q.SalesPerson || '').toLowerCase().trim();
          const qAgencyId = (q.agency_id || '').toLowerCase().trim();
          const qCreatedBy = (q.created_by || '').toLowerCase().trim();

          return (
            (uId && qAgencyId === uId) ||
            (uId && qAgency === uId) ||
            (uName && qAgency === uName) ||
            (uId && qSales === uId) ||
            (uName && qSales === uName) ||
            (uId && qCreatedBy === uId) ||
            (uName && qCreatedBy === uName) ||
            (uName && qAgency.includes(uName)) ||
            (uName && qSales.includes(uName))
          );
        });
      }

      setQuotations(list);
      setLoading(false);
    };
    fetchData();
  }, [saleUser]);

  const filteredQuotations = quotations.filter(q => 
    (q.Project?.toLowerCase().includes(searchTerm.toLowerCase()) || '') ||
    (q.Unit?.toLowerCase().includes(searchTerm.toLowerCase()) || '') ||
    (q.QuotationNo?.toLowerCase().includes(searchTerm.toLowerCase()) || '') ||
    (q.ContactName?.toLowerCase().includes(searchTerm.toLowerCase()) || '') ||
    (q.SalesPerson?.toLowerCase().includes(searchTerm.toLowerCase()) || '')
  );


  if (selectedQuotation) {
    return (
      <QuotationModal
        initialData={selectedQuotation}
        allRooms={allRooms}
        saleUser={saleUser}
        onClose={() => setSelectedQuotation(null)}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white rounded-xl shadow-2xl flex flex-col w-[95vw] h-[90vh]">
        <div className="p-4 border-b flex items-center justify-between sticky top-0 bg-white z-10 rounded-t-xl">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold flex items-center gap-2">
              Quotation List
            </h2>
            {saleUser && saleUser.isAgency && !saleUser.isAdmin && (
              <span className="px-2.5 py-1 bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold rounded-lg flex items-center gap-1.5">
                <UserCheck size={14} className="text-[#c9a84c]" />
                Agency Privacy Filter: {saleUser.name || saleUser.id}
              </span>
            )}
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 border-b bg-slate-50 flex justify-between items-center shrink-0">
          <div className="relative w-[300px]">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-gray-400" />
            </div>
            <input
              type="text"
              className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md leading-5 bg-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-[#c9a84c] focus:border-[#c9a84c] sm:text-sm"
              placeholder="Search Quotations..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="text-sm text-slate-500">
            Total Valid Quotations: {filteredQuotations.length}
          </div>
        </div>

        <div className="flex-1 p-4 min-h-0 min-w-0">
          {loading ? (
            <div className="flex justify-center items-center h-full">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#c9a84c]"></div>
            </div>
          ) : (
            <div className="h-full border rounded-lg overflow-x-auto overflow-y-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-gray-700 uppercase bg-gray-50 sticky top-0 border-b">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">Project</th>
                    <th className="px-4 py-3 whitespace-nowrap">Unit</th>
                    <th className="px-4 py-3 whitespace-nowrap">QuotationNo</th>
                    <th className="px-4 py-3 whitespace-nowrap">Date</th>
                    <th className="px-4 py-3 whitespace-nowrap">Agency</th>
                    <th className="px-4 py-3 whitespace-nowrap">ContactName</th>
                    <th className="px-4 py-3 whitespace-nowrap">Email</th>
                    <th className="px-4 py-3 whitespace-nowrap">Quota</th>
                    <th className="px-4 py-3 whitespace-nowrap">Phone</th>
                    <th className="px-4 py-3 whitespace-nowrap">Status</th>
                    <th className="px-4 py-3 whitespace-nowrap">ExpireDate</th>
                    <th className="px-4 py-3 whitespace-nowrap">SalesPerson</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQuotations.length > 0 ? (
                    filteredQuotations.map((q, idx) => (
                      <tr key={idx} className="bg-white border-b hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-3 whitespace-nowrap">{q.Project || '-'}</td>
                        <td className="px-4 py-3 whitespace-nowrap font-bold">{q.Unit || '-'}</td>
                        <td 
                          className="px-4 py-3 whitespace-nowrap text-[#c9a84c] font-medium cursor-pointer hover:underline"
                          onClick={() => setSelectedQuotation(q)}
                        >
                          {q.QuotationNo || '-'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{q.Date || '-'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{q.Agency || '-'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{q.ContactName || '-'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{q.Email || '-'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{q.Quota || '-'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{q.Phone || '-'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-1 rounded-full text-xs font-semibold ${q.Status?.toLowerCase() === 'issued' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'}`}>
                            {q.Status || '-'}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{q.ExpireDate || '-'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{q.SalesPerson || '-'}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-center text-gray-500">
                        No quotations found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selectedQuotation && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-xl shadow-2xl flex flex-col w-[500px] max-w-full max-h-[90vh]">
            <div className="p-4 border-b flex items-center justify-between sticky top-0 bg-white z-10 rounded-t-xl">
              <h3 className="text-lg font-bold">Quotation Details</h3>
              <button onClick={() => setSelectedQuotation(null)} className="p-2 hover:bg-slate-100 rounded-full">
                <X size={18} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-y-3 gap-x-4">
                <div className="font-bold text-gray-500">Quotation No:</div>
                <div className="font-medium">{selectedQuotation.QuotationNo}</div>
                
                <div className="font-bold text-gray-500">Project:</div>
                <div>{selectedQuotation.Project}</div>
                
                <div className="font-bold text-gray-500">Unit:</div>
                <div>{selectedQuotation.Unit}</div>
                
                <div className="font-bold text-gray-500">Date:</div>
                <div>{selectedQuotation.Date}</div>
                
                <div className="font-bold text-gray-500">Agency:</div>
                <div>{selectedQuotation.Agency || '-'}</div>
                
                <div className="font-bold text-gray-500">Customer Name:</div>
                <div>{selectedQuotation.ContactName}</div>
                
                <div className="font-bold text-gray-500">Email:</div>
                <div>{selectedQuotation.Email || '-'}</div>
                
                <div className="font-bold text-gray-500">Phone:</div>
                <div>{selectedQuotation.Phone || '-'}</div>
                
                <div className="font-bold text-gray-500">Quota:</div>
                <div>{selectedQuotation.Quota || '-'}</div>
                
                <div className="font-bold text-gray-500">Status:</div>
                <div>
                  <span className={`px-2 py-1 rounded-full text-[10px] uppercase font-semibold ${selectedQuotation.Status?.toLowerCase() === 'issued' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'}`}>
                    {selectedQuotation.Status || '-'}
                  </span>
                </div>
                
                <div className="font-bold text-gray-500">Expire Date:</div>
                <div>{selectedQuotation.ExpireDate || '-'}</div>
                
                <div className="font-bold text-gray-500">Sales Person:</div>
                <div>{selectedQuotation.SalesPerson || '-'}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
