import { toCanvas } from 'html-to-image';
import { syncMyAgencyPermissions } from './services/agencyPermission';
import { logDownload } from './services/activity';
import { getToken, setToken, AUTH_EXPIRED_EVENT, PASSWORD_CHANGE_REQUIRED_EVENT, SESSION_EXPIRED_MESSAGE, apiFetch } from './lib/apiClient';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { planNavSync, readNavState, roomCloseSteps, snapKey, type NavSnap } from './lib/navHistory';
import React, { useState, useEffect, useCallback, useMemo, Suspense, lazy } from "react";
import { Room, Project, RoomStatus, SaleUser } from "./types";
import { fetchRooms, resetRoomsCache, updateRoomStatus } from "./services/api";
import { FloorPlan } from "./components/FloorPlan";
import { RoomDetailsModal } from "./components/RoomDetailsModal";
import { ManagerView } from "./components/ManagerView";
import { MatrixView } from "./components/MatrixView";
import { MarinaBuildingMatrix } from "./components/MarinaBuildingMatrix";
import { MapEditor } from "./components/MapEditor";
import { RoomManager } from "./components/RoomManager";
import { AgencyPermissionManager } from "./components/AgencyPermissionManager";
import { SplashScreen } from "./components/SplashScreen";
import { LoginPage } from "./components/LoginPage";
import { MatrixReport } from "./components/MatrixReport";
const PriceByFloorReport = lazy(() => import("./components/PriceByFloorReport"));
import { QuotationModal } from "./components/QuotationModal";
import { QuotationApprovals } from "./components/QuotationApprovals";
import { QuotationListModal } from "./components/QuotationListModal";
import { PROJECTS, LOVEIT_MAP, LUMINA_MAP } from "./constants";
import { getSalesUsers } from "./constants/sales";
import { BOOKING_FEE_STANDARD, formatCurrency, formatDisplayPrice, cn, getRoomPrice, getBookingFee, formatRoomType, APP_CACHE_BUSTER, isPriceVisible, statusInsteadOfPrice, matchesStatusFilter, parseRoomCode, roomShareUrl } from "./lib/utils";
import { roomArea, countsTowardQuota, quotaKindOf } from "./lib/quota";
import { resolveRoomLink } from "./lib/roomLink";
import { indexUploadedPlans, loveitBuilding, loveitFloorPlan, loveitRoomLayoutPlan, setUploadedLoveitPlans } from "./lib/loveitPlans";
import { formatTally, tallyFloor } from "./lib/floorCounts";
import { filterRoomsBySearch, matchesBedroomFilter } from "./lib/roomSearch";
import { ImageLightbox } from "./components/ImageLightbox";
import { fetchPublicFloorPlans } from "./services/projects";
import { getMarinaFloorMap, getMarinaPlanUrl, isInactiveMarinaRoom, isMarinaRoom } from "./marina";
import { HARMONIA_FLOORS, HARMONIA_PROJECT_NAME, getHarmoniaFloorMap, getHarmoniaPlanUrl, harmoniaFloor } from "./harmonia";
import { OLYMPUS_FLOORS, OLYMPUS_PROJECT_NAME, getOlympusFloorMap, getOlympusPlanUrl, olympusBuildingOf, olympusFloor } from "./olympus";
import { useT } from "./i18n";
import { ChangePasswordModal } from "./components/ChangePasswordModal";
import { ProfilePictureModal } from "./components/ProfilePictureModal";
import { UserAvatar } from "./components/UserAvatar";
import { SeasonalDecor } from "./components/SeasonalDecor";
import { SEASON_PREFS, loadSeasonPref, resolveSeason, saveSeasonPref, type SeasonPref } from "./lib/season";
import {
  Search,
  Filter,
  Layers,
  Layout,
  LayoutDashboard,
  LayoutGrid,
  ChevronRight,
  Bell,
  User as UserIcon,
  Users,
  RefreshCcw,
  Tv,
  Maximize,
  Minimize2,
  Building2,
  ShoppingCart,
  Check,
  CreditCard,
  QrCode,
  Banknote,
  Landmark,
  ArrowLeft,
  X,
  Target,
  Clock,
  ChevronDown,
  Key,
  Camera,
  Heart,
  AlertCircle,
  Lock,
  FileText,
  ClipboardList,
  Printer,
  Menu,
} from "lucide-react";
import { MangoDataView } from './components/MangoDataView';
import { UserPermissionManager } from "./components/UserPermissionManager";
import { UserPermissionConfig, filterRoomsByUserPermission, getUserPermissionsFromFirebase, isReadOnlyConfig } from "./services/userPermission";
import { ProjectDashboardModal } from "./components/ProjectDashboardModal";
import { StartingPrices } from "./components/StartingPrices";
import { RoomFilterButton, RoomFilterSummary } from "./components/RoomFilterPanel";
import { EMPTY_FILTERS, applyRoomFilters, isEmptyFilters, mergeFilters, parseSmartQuery, type RoomFilters } from "./lib/roomFilters";
import { visibleStartingPrices, STARTING_PRICES, type StartingPrice } from "./lib/startingPrices";
import {
  getAssignedProjectsForAgency,
  syncAgencyPermissionsFromFirebase,
  hasAgencyProjectPermission,
  filterUnitsByAgencyPermission,
  AgencyProjectPermission
} from "./services/agencyPermission";
import { Compass, FolderKanban, Eye, ShieldCheck } from "lucide-react";
import { ProjectManagement } from "./components/projects/ProjectManagement";
import { ProjectPlanView } from "./components/projects/ProjectPlanView";
import { IntegrationKeys } from "./components/IntegrationKeys";
import { AuditLogViewer } from "./components/AuditLogViewer";
import { reportProjectOf, type ReportProjectId } from "./lib/priceReport/projects";
import { KeyRound, ScrollText } from "lucide-react";
import MaterialsRequisitionButton from "./components/MaterialsRequisitionButton";
import { listPublicProjects, type ProjectSummary } from "./services/projects";
import { motion, AnimatePresence } from "motion/react";
import { COUNTRIES } from "./constants/countries";

// Room Type Mapping for Building A
const ROOM_TYPE_MAP: Record<string, string> = {
  A101: "A",
  A102: "A5",
  A110: "A2",
  A111: "A2",
  A112: "A2",
  A113: "A",
  A114: "A",
  A115: "C",
  A116: "A",
  A117: "A",
  A118: "A3",
  A119: "A3",
  A120: "A3",
  A121: "A",
  A122: "A4",
  A123: "A",
  A124: "A",
  A201: "A",
  A202: "A",
  A203: "A",
  A204: "A",
  A205: "A1",
  A210: "A2",
  A211: "A2",
  A212: "A2",
  A213: "A",
  A214: "A",
  A215: "C",
  A216: "A",
  A217: "A",
  A218: "A3",
  A219: "A3",
  A220: "A3",
  A221: "A",
  A222: "A4",
  A223: "A",
  A224: "A",
  A301: "A",
  A302: "A",
  A303: "A1",
  A304: "A",
  A305: "A",
  A306: "A",
  A307: "B",
  A308: "A",
  A309: "A",
  A310: "A2",
  A311: "A2",
  A312: "A2",
  A313: "A",
  A314: "A",
  A315: "C",
  A316: "A",
  A317: "A",
  A318: "A3",
  A319: "A3",
  A320: "A3",
  A321: "A",
  A322: "A4",
  A323: "A",
  A324: "A",
  A401: "A",
  A402: "A",
  A403: "A1",
  A404: "A",
  A405: "A",
  A406: "A",
  A407: "B",
  A408: "A",
  A409: "A",
  A410: "A2",
  A411: "A2",
  A412: "A2",
  A413: "A",
  A414: "A",
  A415: "C",
  A416: "A",
  A417: "A",
  A418: "A3",
  A419: "A3",
  A420: "A3",
  A421: "A",
  A422: "A4",
  A423: "A",
  A424: "A",
  A501: "A",
  A502: "A",
  A503: "A1",
  A504: "A",
  A505: "A",
  A506: "A",
  A507: "B",
  A508: "A",
  A509: "A",
  A510: "A2",
  A511: "A2",
  A512: "A2",
  A513: "A",
  A514: "A",
  A515: "C",
  A516: "A",
  A517: "A",
  A518: "A3",
  A519: "A3",
  A520: "A3",
  A521: "A",
  A522: "A4",
  A523: "A",
  A524: "A",
  A601: "A",
  A602: "A",
  A603: "A1",
  A604: "A",
  A605: "A",
  A606: "A",
  A607: "B",
  A608: "A",
  A609: "A",
  A610: "A2",
  A611: "A2",
  A612: "A2",
  A613: "A",
  A614: "A",
  A615: "C",
  A616: "A",
  A617: "A",
  A618: "A3",
  A619: "A3",
  A620: "A3",
  A621: "A",
  A622: "A4",
  A623: "A",
  A624: "A",
  A701: "A",
  A702: "A",
  A703: "A1",
  A704: "A",
  A705: "A",
  A706: "A",
  A707: "B",
  A708: "A",
  A709: "A",
  A710: "A2",
  A711: "A2",
  A712: "A2",
  A713: "A",
  A714: "A",
  A715: "C",
  A716: "A",
  A717: "A",
  A718: "A3",
  A719: "A3",
  A720: "A3",
  A721: "A",
  A722: "A4",
  A723: "A",
  A724: "A",
  A801: "A",
  A802: "A",
  A803: "A1",
  A804: "A",
  A805: "A",
  A806: "A",
  A807: "B",
  A808: "A",
  A809: "A",
  A810: "A2",
  A811: "A2",
  A812: "A2",
  A813: "A",
  A814: "A",
  A815: "C",
  A816: "A",
  A817: "A",
  A818: "A3",
  A819: "A3",
  A820: "A3",
  A821: "A",
  A822: "A4",
  A823: "A",
  A824: "A",
};

const SummaryView: React.FC<{
  selectedRooms: Room[];
  setSelectedRooms: React.Dispatch<React.SetStateAction<Room[]>>;
  customerInfo: any;
  setCustomerInfo: React.Dispatch<React.SetStateAction<any>>;
  isFQQuotaFull: boolean;
  isTcTqFull: boolean;
  activeProject: Project;
  onBack: () => void;
  onNext: () => void;
  onPreviewRoom: (room: Room) => void;
  saleUser: SaleUser | null;
}> = ({
  selectedRooms,
  setSelectedRooms,
  customerInfo,
  setCustomerInfo,
  isFQQuotaFull,
  isTcTqFull,
  activeProject,
  onBack,
  onNext,
  onPreviewRoom,
  saleUser,
}) => {
  useEffect(() => {
    if (saleUser && !customerInfo.sale) {
      setCustomerInfo((prev) => ({ ...prev, sale: saleUser.name }));
    }
  }, [saleUser, customerInfo.sale]);

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-slate-50">
      <div className="px-8 py-6 border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-400"
          >
            <ArrowLeft size={20} />
          </button>
          <h2 className="text-xl font-display font-black text-slate-900 uppercase tracking-tight">
            Booking Summary
          </h2>
        </div>
        <div className="text-xs font-bold text-slate-400">Step 1 of 2</div>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 p-8 flex flex-col md:flex-row gap-8 scrollbar-thin">
        <div className="flex-1 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto scrollbar-thin">
            <table className="w-full text-left min-w-[600px] md:min-w-0">
              <thead className="bg-slate-50 text-[10px] font-black uppercase text-slate-400 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Type/Size</th>
                  <th className="px-4 py-3">Quota</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {selectedRooms.map((room, idx) => (
                  <tr
                    key={`booking-summary-row-${room.Building || "B"}-${room.Floor || "1"}-${room.Room}-${idx}`}
                    className="text-xs group"
                  >
                    <td className="px-4 py-4 font-bold text-slate-900">
                      <button
                        onClick={() => onPreviewRoom(room)}
                        className="hover:text-[#c9a84c] transition-colors flex items-center gap-2 group/room"
                      >
                        {room.Room}
                        <Target
                          size={12}
                          className="opacity-0 group-hover/room:opacity-100 transition-opacity"
                        />
                      </button>
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-[10px] text-slate-400 font-medium">
                        {formatRoomType(room.Type)}
                      </div>
                      <div className="text-[11px] font-bold text-slate-900">
                        {room.Size} SQ.M
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex gap-1">
                        <button
                          disabled={
                            isTcTqFull &&
                            room.Quota !== "TC" &&
                            room.Quota !== "TQ"
                          }
                          onClick={() =>
                            setSelectedRooms((prev) =>
                              prev.map((r) =>
                                r.Room === room.Room
                                  ? { ...r, Quota: "TC" }
                                  : r,
                              ),
                            )
                          }
                          className={cn(
                            "px-2 py-1 rounded-md text-[9px] font-bold border transition-all",
                            room.Quota === "TC"
                              ? "bg-slate-900 border-slate-900 text-white"
                              : isTcTqFull
                                ? "opacity-30 cursor-not-allowed border-slate-200 text-slate-400"
                                : "border-slate-200 text-slate-400 hover:border-slate-900",
                          )}
                          title={isTcTqFull ? "TC/TQ Quota Full (51%)" : ""}
                        >
                          TC
                        </button>
                        <button
                          disabled={
                            isTcTqFull &&
                            room.Quota !== "TC" &&
                            room.Quota !== "TQ"
                          }
                          onClick={() =>
                            setSelectedRooms((prev) =>
                              prev.map((r) =>
                                r.Room === room.Room
                                  ? { ...r, Quota: "TQ" }
                                  : r,
                              ),
                            )
                          }
                          className={cn(
                            "px-2 py-1 rounded-md text-[9px] font-bold border transition-all",
                            room.Quota === "TQ"
                              ? "bg-slate-900 border-slate-900 text-white"
                              : isTcTqFull
                                ? "opacity-30 cursor-not-allowed border-slate-200 text-slate-400"
                                : "border-slate-200 text-slate-400 hover:border-slate-900",
                          )}
                          title={isTcTqFull ? "TC/TQ Quota Full (51%)" : ""}
                        >
                          TQ
                        </button>
                        <button
                          disabled={isFQQuotaFull && room.Quota !== "FQ"}
                          onClick={() =>
                            setSelectedRooms((prev) =>
                              prev.map((r) =>
                                r.Room === room.Room
                                  ? { ...r, Quota: "FQ" }
                                  : r,
                              ),
                            )
                          }
                          className={cn(
                            "px-2 py-1 rounded-md text-[9px] font-bold border transition-all",
                            room.Quota === "FQ"
                              ? "bg-slate-900 border-slate-900 text-white"
                              : isFQQuotaFull
                                ? "opacity-30 cursor-not-allowed border-slate-200 text-slate-400"
                                : "border-slate-200 text-slate-400 hover:border-slate-900",
                          )}
                          title={isFQQuotaFull ? "FQ Quota Full (49%)" : ""}
                        >
                          FQ
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-right font-black text-slate-900">
                      {isPriceVisible(room) ? formatDisplayPrice(getRoomPrice(room)) : statusInsteadOfPrice(room)}
                    </td>
                    <td className="px-4 py-4">
                      <button
                        onClick={() =>
                          setSelectedRooms((prev) =>
                            prev.filter((r) => r.Room !== room.Room),
                          )
                        }
                        className="opacity-0 group-hover:opacity-100 p-1 hover:text-rose-500 transition-all"
                      >
                        <X size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="w-full md:w-80 space-y-4">
          <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
            <h3 className="text-xs font-black uppercase text-[#c9a84c]">
              Customer Information
            </h3>
            <div className="space-y-3">
              <input
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-900 outline-none focus:border-[#c9a84c]"
                placeholder="Name *"
                value={customerInfo.name}
                onChange={(e) =>
                  setCustomerInfo({ ...customerInfo, name: e.target.value })
                }
              />
              <div className="flex gap-2">
                <div className="relative group w-24 shrink-0">
                  <select
                    className="w-full appearance-none bg-white border border-slate-200 rounded-xl pl-3 pr-8 py-2.5 text-xs text-slate-900 outline-none focus:border-[#c9a84c] cursor-pointer"
                    value={customerInfo.countryCode || "+66"}
                    onChange={(e) =>
                      setCustomerInfo({
                        ...customerInfo,
                        countryCode: e.target.value,
                      })
                    }
                  >
                    {COUNTRIES.map((country, idx) => (
                      <option
                        key={`country-${idx}-${country.code}`}
                        value={country.dialCode}
                      >
                        {country.flag} {country.dialCode}
                      </option>
                    ))}
                  </select>
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                    <ChevronDown size={14} />
                  </div>
                </div>
                <input
                  type="tel"
                  className="flex-1 bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-900 outline-none focus:border-[#c9a84c]"
                  placeholder="Mobile * (e.g. 812345678)"
                  value={customerInfo.mobile}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, "");
                    setCustomerInfo({ ...customerInfo, mobile: val });
                  }}
                />
              </div>
              <input
                className={cn(
                  "w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-900 outline-none focus:border-[#c9a84c]",
                  saleUser && "bg-slate-50 cursor-not-allowed opacity-75",
                )}
                placeholder="Sale Name"
                value={customerInfo.sale}
                onChange={(e) =>
                  !saleUser &&
                  setCustomerInfo({ ...customerInfo, sale: e.target.value })
                }
                readOnly={!!saleUser}
              />
              <input
                className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-900 outline-none focus:border-[#c9a84c]"
                placeholder="Agency"
                value={customerInfo.agency}
                onChange={(e) =>
                  setCustomerInfo({ ...customerInfo, agency: e.target.value })
                }
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 p-5 rounded-2xl text-slate-900 shadow-sm">
            <div className="space-y-3 mb-4">
              <div className="flex justify-between items-baseline gap-4">
                <span className="text-[10px] font-black uppercase text-slate-400 min-w-fit">
                  Total Property Value
                </span>
                <span className="text-lg md:text-xl font-black text-right break-all">
                  {formatCurrency(
                    selectedRooms.reduce((acc, r) => acc + getRoomPrice(r), 0),
                  )}
                </span>
              </div>
              <div className="flex justify-between items-baseline border-t border-slate-100 pt-2 gap-4">
                <span className="text-[10px] font-black uppercase text-slate-400 min-w-fit">
                  Total Booking Fee
                </span>
                <span className="text-lg md:text-xl font-black text-right break-all">
                  {formatCurrency(
                    selectedRooms.reduce((acc, r) => acc + getBookingFee(r), 0),
                  )}
                </span>
              </div>
            </div>
            <p className="text-[9px] font-bold text-slate-400 mb-4 uppercase">
              {/* ค่าจองไม่เท่ากันทุกห้อง (ห้องสองห้องนอนและ LUMINA คือ 200,000) จึงบอกตามห้องที่เลือกจริง ไม่ฝังเลขไว้ */}
              {`Booking Fee: ${[...new Set(selectedRooms.map((r) => getBookingFee(r)))]
                .sort((a, b) => a - b)
                .map((f) => formatCurrency(f))
                .join(" / ") || formatCurrency(BOOKING_FEE_STANDARD)} per ${
                String(activeProject) === "lumina" ? "house" : "room"
              }`}
            </p>
            <button
              disabled={
                !customerInfo.name ||
                customerInfo.mobile.length < 9 ||
                selectedRooms.some((r) => !r.Quota)
              }
              onClick={onNext}
              className="w-full bg-black text-white py-3 rounded-xl font-display font-black text-sm hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 disabled:scale-100"
            >
              Confirm Selection
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const PaymentView: React.FC<{
  selectedRooms: Room[];
  customerInfo: any;
  paymentMethod: any;
  setPaymentMethod: any;
  setShowQRModal: (show: boolean) => void;
  onBack: () => void;
  onConfirm: () => void;
  isConfirming: boolean;
}> = ({
  selectedRooms,
  customerInfo,
  paymentMethod,
  setPaymentMethod,
  setShowQRModal,
  onBack,
  onConfirm,
  isConfirming,
}) => {
  const totalFee = selectedRooms.reduce((acc, r) => acc + getBookingFee(r), 0);

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-slate-50">
      <div className="px-8 py-6 border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-400"
          >
            <ArrowLeft size={20} />
          </button>
          <h2 className="text-xl font-display font-black text-[#c9a84c] uppercase tracking-tight">
            Payment Method
          </h2>
        </div>
        <div className="text-xs font-bold text-slate-400">Step 2 of 2</div>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 p-8 flex flex-col items-center text-slate-900 scrollbar-thin">
        <div className="w-full max-w-xl space-y-8">
          <div className="bg-white p-6 rounded-3xl border border-slate-200 flex flex-col items-center text-center">
            <div className="text-[10px] font-black uppercase text-slate-400 mb-1">
              Total Payment Due (Booking Fee)
            </div>
            <div className="text-2xl md:text-4xl font-black text-[#c9a84c] mb-2 break-all px-4">
              {formatCurrency(totalFee)}
            </div>
            <div className="text-[10px] font-bold text-slate-400 mb-6 uppercase tracking-widest break-all px-4">
              Property Value:{" "}
              {formatCurrency(
                selectedRooms.reduce((acc, r) => acc + getRoomPrice(r), 0),
              )}
            </div>

            <div className="grid grid-cols-2 gap-4 w-full">
              <PaymentOption
                active={paymentMethod === "CASH"}
                onClick={() => setPaymentMethod("CASH")}
                icon={<Banknote size={24} />}
                label="CASH"
              />
              <PaymentOption
                active={paymentMethod === "QR Code"}
                onClick={() => {
                  setPaymentMethod("QR Code");
                  setShowQRModal(true);
                }}
                icon={<QrCode size={24} />}
                label="QR Code"
              />
              <PaymentOption
                active={paymentMethod === "Credit Card"}
                onClick={() => setPaymentMethod("Credit Card")}
                icon={<CreditCard size={24} />}
                label="Credit Card"
              />
              <PaymentOption
                active={paymentMethod === "Transfer"}
                onClick={() => setPaymentMethod("Transfer")}
                icon={<Landmark size={24} />}
                label="Transfer"
              />
            </div>
          </div>

          <div className="bg-slate-50 p-6 rounded-3xl border border-slate-200 space-y-4 text-slate-900">
            <h3 className="text-xs font-black uppercase text-slate-400">
              Booking Review
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-[9px] font-black uppercase text-slate-400">
                  Customer
                </div>
                <div className="text-sm font-bold">{customerInfo.name}</div>
              </div>
              <div>
                <div className="text-[9px] font-black uppercase text-slate-400">
                  Mobile
                </div>
                <div className="text-sm font-bold">
                  {customerInfo.countryCode || "+66"} {customerInfo.mobile}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedRooms.map((r, idx) => (
                <div
                  key={`payment-view-${r.Building}-${r.Floor}-${r.Room}-${idx}`}
                  className="bg-white px-3 py-1.5 rounded-lg border border-slate-200 text-[10px] font-bold"
                >
                  {r.Room}{" "}
                  <span className="text-[#c9a84c] ml-1">{r.Quota}</span>
                </div>
              ))}
            </div>
          </div>

          <button
            disabled={!paymentMethod || isConfirming}
            onClick={onConfirm}
            className="w-full bg-[#c9a84c] text-black py-4 rounded-2xl font-display font-black text-lg hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-50 disabled:scale-100 shadow-[0_20px_40px_rgba(201,168,76,0.2)]"
          >
            {isConfirming ? "Processing..." : "Complete Booking"}
          </button>
        </div>
      </div>
    </div>
  );
};

const PaymentOption: React.FC<{
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}> = ({ active, onClick, icon, label }) => (
  <button
    onClick={onClick}
    className={cn(
      "flex flex-col items-center justify-center p-6 rounded-2xl border-2 transition-all gap-2",
      active
        ? "bg-[#c9a84c]/10 border-[#c9a84c] text-[#c9a84c]"
        : "bg-[#0b0b0f] border-[#2a2a38] text-[#777] hover:border-[#444]",
    )}
  >
    {icon}
    <span className="text-xs font-black uppercase">{label}</span>
  </button>
);

const SuccessView: React.FC<{
  bookingDetails: { id: string; time: string };
  customerInfo: any;
  selectedRooms: Room[];
  onClose: () => void;
}> = ({ bookingDetails, customerInfo, selectedRooms, onClose }) => {
  return (
    <div className="flex flex-col items-center justify-center flex-1 min-h-0 overflow-y-auto p-8 text-center bg-slate-50">
      <motion.div
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", damping: 10, stiffness: 100 }}
        className="w-20 h-20 bg-amber-500 rounded-full flex items-center justify-center text-black mb-6 shadow-lg"
      >
        <Clock size={40} strokeWidth={4} />
      </motion.div>
      <h2 className="text-3xl font-display font-black text-slate-900 mb-2">
        Booking Success!
      </h2>
      <p className="text-slate-500 max-w-sm mb-8 font-medium">
        Status set to{" "}
        <span className="text-amber-500 font-bold">Waiting Payment</span>.
        Please proceed with the payment to finalize.
      </p>

      <div className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 overflow-hidden mb-8 shadow-sm">
        <div className="p-8 space-y-6 text-slate-900">
          <div className="flex flex-col md:flex-row justify-between items-start gap-4 md:gap-8">
            <div className="text-left w-full">
              <p className="text-[10px] font-black uppercase text-slate-400 tracking-[0.2em] mb-2">
                Booking ID
              </p>
              <p className="text-2xl md:text-4xl font-mono font-black text-[#c9a84c] tracking-wider select-all break-all">
                {bookingDetails.id}
              </p>
            </div>
            <div className="text-left md:text-right w-full">
              <p className="text-[10px] font-black uppercase text-slate-400 tracking-[0.2em] mb-2">
                Status
              </p>
              <span className="inline-block px-3 py-1 bg-amber-500/10 text-amber-500 rounded-full text-[10px] font-black uppercase tracking-widest border border-amber-500/20">
                Waiting Payment
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 py-6 border-y border-slate-100">
            <div className="text-left">
              <p className="text-[10px] font-black uppercase text-slate-400 tracking-[0.2em] mb-2">
                Customer Info
              </p>
              <p className="text-sm font-bold text-slate-900">
                {customerInfo.name}
              </p>
              <p className="text-xs text-slate-400">
                {customerInfo.countryCode || "+66"} {customerInfo.mobile}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-black uppercase text-slate-400 tracking-[0.2em] mb-2">
                Booking Time
              </p>
              <p className="text-sm font-bold text-slate-900">
                {bookingDetails.time}
              </p>
            </div>
          </div>

          <div className="text-left">
            <p className="text-[10px] font-black uppercase text-slate-400 tracking-[0.2em] mb-3">
              Associated Units
            </p>
            <div className="flex flex-wrap gap-2" key="associated-units-list">
              {selectedRooms.map((r, idx) => (
                <div
                  key={`booking-success-unit-${r.Building || "B"}-${r.Floor || "1"}-${r.Room}-${idx}`}
                  className="bg-slate-50 px-4 py-2 rounded-xl border border-slate-200 flex items-center gap-3"
                >
                  <span className="text-xs font-black text-slate-900">
                    {r.Room}
                  </span>
                  <span className="w-1 h-1 bg-slate-200 rounded-full" />
                  <span className="text-[10px] font-bold text-[#c9a84c]">
                    {r.Quota}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <button
        onClick={onClose}
        className="px-12 py-4 bg-[#c9a84c] text-black rounded-2xl font-display font-black text-sm hover:scale-105 active:scale-95 transition-all shadow-lg"
      >
        Back to Dashboard
      </button>
    </div>
  );
};

/** โครงการที่แสดงเป็นแท็บแบบ "other" (จัดกลุ่มตามชื่อ Project ในข้อมูลห้อง) */
type OtherProjectTabConfig = { label: string; name: string; img: string; slot: "afterLumina" | "end" };
export const OTHER_PROJECT_TABS: OtherProjectTabConfig[] = [
  { label: "Marina", name: "MARINA GOLDEN BAY VICTORIA", img: "/MGB.png", slot: "afterLumina" },
  { label: "Pattaya", name: "CITY GARDEN PATTAYA", img: "/CGT.jpg", slot: "end" },
  { label: "Pratumnak", name: "CITY GARDEN PRATUMNAK", img: "/CGP.jpg", slot: "end" },
  { label: "Paradise", name: "PARADISE OCEAN VIEW", img: "/Paradise.svg", slot: "end" },
  { label: "The Cloud", name: "THE CLOUD PATTAYA", img: "/TC.jpg", slot: "end" },
  { label: "Tropicana", name: "CITY GARDEN TROPICANA", img: "/Tropicana.png", slot: "end" },
];

/** โครงการ Marina: แถบซ้ายแสดงเป็นช่วงชั้น 1-10, 11-20, ... แทนรายชื่อโครงการ */
/** กล่องโควตา TC+TQ (51%) / FQ (49%) — ใช้ทั้งหัว Matrix และหน้าแปลนชั้นของ Marina */
const QuotaBox: React.FC<{ tcTqPercentage: number; tcTqLimit: number; isTcTqFull: boolean; fqPercentage: number; fqLimit: number; isFQQuotaFull: boolean }> = ({ tcTqPercentage, tcTqLimit, isTcTqFull, fqPercentage, fqLimit, isFQQuotaFull }) => (
  <div className="flex items-center gap-3 sm:gap-4 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80">
    <div className="flex flex-col gap-0.5 min-w-[85px] sm:min-w-[100px]">
      <div className="flex justify-between items-center gap-2">
        <span className="text-[9px] font-black text-slate-400 uppercase tracking-tight">
          TC+TQ (51%)
        </span>
        <span
          className={cn(
            "text-[10px] font-bold",
            isTcTqFull ? "text-rose-600" : "text-blue-600",
          )}
        >
          {tcTqPercentage.toFixed(1)}%
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full overflow-hidden bg-slate-200">
        <div
          className={cn(
            "h-full transition-all duration-700",
            isTcTqFull ? "bg-rose-500" : "bg-blue-500",
          )}
          style={{
            width: `${Math.min(100, (tcTqPercentage / tcTqLimit) * 100)}%`,
          }}
        />
      </div>
    </div>

    <div className="w-px h-6 bg-slate-200" />

    <div className="flex flex-col gap-0.5 min-w-[85px] sm:min-w-[100px]">
      <div className="flex justify-between items-center gap-2">
        <span className="text-[9px] font-black text-slate-400 uppercase tracking-tight">
          FQ (49%)
        </span>
        <span
          className={cn(
            "text-[10px] font-bold",
            isFQQuotaFull ? "text-rose-600" : "text-emerald-600",
          )}
        >
          {fqPercentage.toFixed(1)}%
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full overflow-hidden bg-slate-200">
        <div
          className={cn(
            "h-full transition-all duration-700",
            isFQQuotaFull ? "bg-rose-500" : "bg-emerald-500",
          )}
          style={{
            width: `${Math.min(100, (fqPercentage / fqLimit) * 100)}%`,
          }}
        />
      </div>
    </div>
  </div>
);

export const MARINA_PROJECT_NAME = "MARINA GOLDEN BAY VICTORIA";
export const MARINA_FLOOR_RANGES: { label: string; from: number; to: number }[] = [
  { label: "1-10", from: 1, to: 10 },
  { label: "11-20", from: 11, to: 20 },
  { label: "21-30", from: 21, to: 30 },
  { label: "31-40", from: 31, to: 40 },
  { label: "41-50", from: 41, to: 50 },
];

/** เลขชั้นของห้อง (จากคอลัมน์ Floor ถ้าไม่มีให้ถอดจากเลขห้อง เช่น MGB1205 → 12) */
export const getRoomFloorNumber = (r: any): number | null => {
  const digits = String(r?.Room ?? "").replace(/[^0-9]/g, "");
  const hasFloorCol = /[0-9]/.test(String(r?.Floor ?? ""));
  if (!hasFloorCol && digits.length < 3) return null;
  return parseRoomCode(r).floor;
};

export const isInFloorRange = (r: any, rangeLabel: string): boolean => {
  if (!rangeLabel || rangeLabel === "ALL") return true;
  const range = MARINA_FLOOR_RANGES.find((x) => x.label === rangeLabel);
  if (!range) return true;
  const n = getRoomFloorNumber(r);
  return n !== null && n >= range.from && n <= range.to;
};

const OtherProjectTab: React.FC<{ proj: OtherProjectTabConfig; active: boolean; onSelect: () => void }> = ({ proj, active, onSelect }) => (
  <div
    className="flex flex-col items-center justify-center shrink-0 group cursor-pointer"
    onClick={onSelect}
    title={proj.name}
  >
    <div
      className={cn(
        "flex items-center justify-center rounded-xl border-2 w-[68px] h-[52px] shrink-0 bg-white p-1 shadow-sm transition-all duration-300",
        active
          ? "opacity-100 scale-105 border-slate-900 shadow-md bg-slate-900/5 ring-1 ring-slate-900/15"
          : "opacity-75 group-hover:opacity-100 border-slate-200 group-hover:border-slate-400"
      )}
    >
      <img
        src={proj.img}
        alt={proj.label}
        className="max-w-full max-h-full object-contain rounded-lg"
        referrerPolicy="no-referrer"
        onError={(e) => {
          (e.target as HTMLImageElement).src = `https://placehold.co/68x52/FFF/000?text=${encodeURIComponent(proj.label)}`;
        }}
      />
    </div>
    <span className={cn(
      "text-[10px] font-bold tracking-tight leading-tight mt-1 text-center whitespace-nowrap transition-colors",
      active ? "text-slate-950 font-black" : "text-slate-500 group-hover:text-slate-800"
    )}>
      {proj.label}
    </span>
  </div>
);

export const getProjectType = (r: any): "lumina" | "loveit" | "olympus" | "harmonia" | "cgt" | "other" => {
  const p = String(r.Project || "").toUpperCase().trim();
  const b = String(r.Building || "").toUpperCase().trim();
  const roomStr = String(r.Room || "").toUpperCase().trim();
  
  if (p.includes("LUMINA") || b.includes("LUMINA") || b === "HOUSE" || roomStr.startsWith("L")) {
    return "lumina";
  }
  
  if (p.includes("OLYMPUS") || p.includes("OPL") || b.includes("OLYMPUS") || b.includes("OPL") || ["APOLLO", "BARCELON", "BARCELONA", "CORSICA", "DELOS", "EDEN", "FLORENCE"].some(x => b.includes(x) || roomStr.includes(x))) {
    return "olympus";
  }

  if (p.includes("HARMONIA") || p.includes("HAR") || b.includes("HARMONIA") || b.includes("APUS") || b.includes("BELLA") || b.includes("CASTRO") || b.includes("DIAMOND")) {
    return "harmonia";
  }

  if (p.includes("TOWER") || p.includes("CGT") || b.includes("TOWER")) {
    return "cgt";
  }
  
  if (p.includes("LOVEIT") || p.includes("LOVE IT") || b.includes("LOVEIT")) {
    return "loveit";
  }
  
  if (p && p !== "UNDEFINED" && p !== "NULL" && p !== "FALSE") {
    return "other";
  }
  
  if (["A", "B", "C", "D"].includes(b) || b.startsWith("BUILDING A") || b.startsWith("BUILDING B") || b.startsWith("BUILDING C") || b.startsWith("BUILDING D")) {
    return "loveit";
  }
  
  // If no explicit project and not matching LoveIt buildings, it's likely an anomaly or another project
  // Since LoveIt only has A, B, C, D. Let's make anything else 'other'.
  if (b !== "" && !["A", "B", "C", "D"].includes(b) && !b.startsWith("BUILDING")) {
    return "other";
  }
  
  return "loveit";
};

export default function App() {

  const { t, lang, setLang } = useT();
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showProfilePicture, setShowProfilePicture] = useState(false);
  const [seasonPref, setSeasonPref] = useState<SeasonPref>(() => loadSeasonPref());
  const season = resolveSeason(seasonPref, new Date());
  // บัญชีที่ผู้ดูแลสร้างด้วยรหัสเริ่มต้น: ต้องเปลี่ยนรหัสผ่านก่อนใช้งานอื่น (เซิร์ฟเวอร์บล็อกทุก API จนกว่าจะเปลี่ยน)
  const [mustChangePassword, setMustChangePassword] = useState(false);
  React.useEffect(() => {
    const on = () => setMustChangePassword(true);
    window.addEventListener(PASSWORD_CHANGE_REQUIRED_EVENT, on);
    return () => window.removeEventListener(PASSWORD_CHANGE_REQUIRED_EVENT, on);
  }, []);
  const [isOnline, setIsOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  const [rooms, setRooms] = useState<Room[]>([]);
  /**
   * แปลนชั้นของ LOVEIT ที่ผู้ดูแลระบบอัปโหลดเองในหน้า Project Management
   * ถ้ามีจะถูกใช้แทนไฟล์ใน public/ — เปลี่ยนรูปได้โดยไม่ต้อง deploy
   *
   * ตัวดัชนีเก็บไว้ใน lib/loveitPlans (module state) เพราะ getFloorPlanUrl() ถูกเรียก
   * จากหลายคอมโพเนนต์ที่ไม่ได้รับ props สายนี้ ตัวนับนี้มีไว้สั่ง re-render หลังโหลดเสร็จเท่านั้น
   */
  const [uploadedPlanRevision, setUploadedPlanRevision] = useState(0);
  const [activeProject, setActiveProject] = useState<string>('ALL');
  const [selectedBuilding, setSelectedBuilding] = useState("A");
  const [selectedFloor, setSelectedFloor] = useState("1");
  /** ช่วงชั้นที่เลือกเมื่ออยู่ในแท็บ Marina ("ALL" หรือ "1-10", "11-20", ...) */
  const [selectedFloorRange, setSelectedFloorRange] = useState("ALL");
  // รูปแบบห้องด้านล่างหน้าจอง กดแล้วเปิดเต็มจอ — บนจอเล็กย่อจนอ่านขนาดห้องไม่ออก
  const [layoutZoomSrc, setLayoutZoomSrc] = useState<string | null>(null);
  /** ชั้นที่เลือกดูแผนผังในแท็บ Marina (null = ยังไม่เลือก) */
  const [selectedMarinaFloor, setSelectedMarinaFloor] = useState<number | null>(null);
  const [selectedRooms, setSelectedRooms] = useState<Room[]>([]);
  const [bookingStep, setBookingStep] = useState<
    "selecting" | "summary" | "payment" | "success"
  >("selecting");
  const [customerInfo, setCustomerInfo] = useState({
    name: "",
    mobile: "",
    countryCode: "+66",
    sale: "",
    agency: "",
  });
  const [paymentMethod, setPaymentMethod] = useState<
    "CASH" | "QR Code" | "Credit Card" | "Transfer" | null
  >(null);
  const [showQRModal, setShowQRModal] = useState(false);
  const [showPriceByFloor, setShowPriceByFloor] = useState(false);
  const [bookingDetails, setBookingDetails] = useState<{
    id: string;
    time: string;
  } | null>(null);

  const [showComingSoon, setShowComingSoon] = useState(false);

  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null); // For individual details if needed, but we'll prefer multi
  const [isTVMode, setIsTVMode] = useState(false);
  const [lastSync, setLastSync] = useState(new Date());
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const viewMode = (searchParams.get('view') || "seller") as string;
  const location = useLocation();
  const navigate = useNavigate();
  /** หน้าปัจจุบัน (แท็บโครงการ/อาคาร/ชั้น/หน้าซ้อน) — อัปเดตทุกรอบวาด ใช้ตอนเขียนประวัติ Back/Forward (lib/navHistory) */
  const navSnapRef = React.useRef<NavSnap | null>(null);
  /** สแนปช็อตที่บันทึกไว้กับรายการประวัติปัจจุบัน */
  const entryNav = React.useRef<NavSnap | null>(null);
  const locStateRef = React.useRef<unknown>(location.state);
  locStateRef.current = location.state;
  const setViewMode = (mode: string) => {
    // เปลี่ยนหน้าแล้วทิ้ง ?room= ไปด้วย เพราะออกจากห้องนั้นแล้ว
    // รอให้ state อื่นที่เปลี่ยนจากการกดเดียวกัน (แท็บโครงการ/อาคาร/ชั้น) ถูกใช้ก่อน แล้วค่อยเพิ่มรายการประวัติ
    // สแนปช็อตที่แนบจึงเป็นหน้าใหม่จริง · มุมมองเดิมและไม่มีห้องเปิด = ไม่ต้องเพิ่มรายการซ้ำ (เดิมกดแท็บทีไรก็เพิ่ม ?view=seller ซ้ำ กด Back แล้วไม่เห็นอะไรเปลี่ยน)
    setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (mode === (params.get('view') || 'seller') && !params.get('room')) return;
      entryNav.current = navSnapRef.current;
      setSearchParams({ view: mode }, { state: { nav: navSnapRef.current ?? undefined, roomDepth: 0 } });
    }, 0);
  };
  /** ลิงก์ตรงไปห้อง: ?project=loveit&room=A1203 */
  const roomParam = searchParams.get('room') ?? '';
  const projectParam = searchParams.get('project') ?? '';
  const [globalSearchTerm, setGlobalSearchTerm] = useState("");
  /** ตัวกรองราคา/ชนิดห้อง/โควตา/ขนาด — ใช้ร่วมกันทั้งแถบบนจอใหญ่และแผงตัวกรองบนมือถือ (lib/roomFilters) */
  const [filters, setFilters] = useState<RoomFilters>(EMPTY_FILTERS);
  const [filterStatus, setFilterStatus] = useState("All");
  const [isLoading, setIsLoading] = useState(true);
  const [previewInfo, setPreviewInfo] = useState<{
    image: string;
    title: string;
    building?: string;
  } | null>(null);
  const [isPreviewZoomed, setIsPreviewZoomed] = useState(false);
  const [saleUser, setSaleUser] = useState<SaleUser | null>(() => {
    try {
      const stored = localStorage.getItem("current_sale_user");
      return stored ? JSON.parse(stored) : null;
    } catch(e) { return null; }
  });

  useEffect(() => {
    if (!saleUser) return; // แปลนที่อัปโหลดอ่านได้เฉพาะผู้ที่ล็อกอินแล้ว
    let cancelled = false;
    const load = () => {
      fetchPublicFloorPlans(PROJECTS.find((p) => p.id === 'loveit')!.name)
        .then((data) => {
          if (cancelled) return;
          const index = indexUploadedPlans(data);
          setUploadedLoveitPlans(index);
          // ไม่มีแปลนที่อัปไว้เลยก็ไม่ต้อง re-render — หน้าเว็บใช้ไฟล์ใน public/ อยู่แล้ว
          if (index.floors.size || index.layouts.size) setUploadedPlanRevision((n) => n + 1);
        })
        // โหลดไม่ได้ก็ใช้ไฟล์ใน public/ ต่อไป ไม่ควรทำให้หน้าเว็บพัง
        .catch((e) => console.warn('[loveit] could not load uploaded floor plans:', e));
    };
    load();
    /**
     * โหลดใหม่ทุกครั้งที่กลับมาที่แท็บนี้
     *
     * ผู้ดูแลระบบมักเปิดหน้าจองค้างไว้แล้วไปอัปแปลนในอีกแท็บ ของเดิมโหลดครั้งเดียวตอนเปิดหน้า
     * แท็บที่เปิดค้างจึงยังโชว์แปลนเก่าจนกว่าจะรีเฟรชเอง ซึ่งไม่มีอะไรบอกให้ทำ
     */
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVisible); };
  }, [saleUser?.id]);

  useEffect(() => {
    setSelectedFloorRange("ALL");
  }, [activeProject, selectedFloor]);

  React.useEffect(() => {
    if (saleUser) localStorage.setItem("current_sale_user", JSON.stringify(saleUser));
    else localStorage.removeItem("current_sale_user");
  }, [saleUser]);

  // ถ้าไม่มีโทเค็น (หมดอายุ/ถูกล้าง) ให้ออกจากระบบฝั่ง client ด้วย
  React.useEffect(() => {
    if (saleUser && !getToken()) {
      setSaleUser(null);
      return;
    }
  }, [saleUser]);
  const [showGlobalQuotation, setShowGlobalQuotation] = useState(false);
  const [showQuotationList, setShowQuotationList] = useState(false);
  // Project Management: โครงการจากฐานข้อมูล (แท็บโครงการใหม่ + หน้าแปลนคลิกได้)
  const [apiProjects, setApiProjects] = useState<Pick<ProjectSummary, "id" | "name" | "code" | "type" | "logoThumbUrl" | "logoUrl" | "status" | "settings">[]>([]);
  const [planProjectName, setPlanProjectName] = useState<string>("");
  useEffect(() => {
    if (!saleUser) { setApiProjects([]); return; } // ต้องล็อกอินก่อนถึงจะดึงรายการโครงการได้
    if (viewMode === "project-manager") return; // โหลดใหม่เมื่อออกจากหน้าจัดการ (อาจมีการเพิ่ม/แก้โครงการ)
    listPublicProjects().then(setApiProjects).catch(() => {});
  }, [viewMode, saleUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  /** แท็บโครงการที่สร้างจาก Project Management และยังไม่มีแท็บตายตัวในแอป (จัดกลุ่มแบบ "other" ตามชื่อโครงการ) */
  const dynamicProjectTabs = useMemo(() => {
    const fixed = new Set([...OTHER_PROJECT_TABS.map((t) => t.name.toLowerCase()), ...PROJECTS.map((p) => p.name.toLowerCase())]);
    return apiProjects
      .filter((p) => p.status === "active" && !fixed.has(p.name.toLowerCase()) && getProjectType({ Project: p.name }) === "other")
      .map((p) => ({ label: p.name.length > 14 ? p.code : p.name, name: p.name, img: p.logoThumbUrl || p.logoUrl || "", slot: "end" as const }));
  }, [apiProjects]);
  /** เปิด Room Matrix ของโครงการ (แท็บตายตัวใช้ id เดิม, โครงการอื่นจัดกลุ่มแบบ "other") */
  const openProjectMatrix = (p: { name: string }) => {
    const fixed = PROJECTS.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
    const otherTab = OTHER_PROJECT_TABS.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
    if (fixed && fixed.id !== "other") { setActiveProject(fixed.id); setSelectedBuilding("ALL"); }
    else { setActiveProject("other"); setSelectedBuilding("ALL"); setSelectedFloor(otherTab?.name ?? p.name); }
    setViewMode("seller");
  };
  const openProjectPlan = (p: { name: string }) => { setPlanProjectName(p.name); setViewMode("project-plan"); };
  const [sessionExpired, setSessionExpired] = useState(false);
  // ข้อความจากเซิร์ฟเวอร์เมื่อถูกเตะเพราะบัญชีเดียวกันล็อกอินจากเครื่องอื่น (ว่าง = หมดอายุธรรมดา)
  const [sessionNotice, setSessionNotice] = useState('');
  // โทเค็นหมดอายุ (7 วัน) / ไม่ถูกต้อง → เซิร์ฟเวอร์ตอบ 401: ออกจากระบบฝั่ง client แล้วกลับไปหน้าล็อกอินพร้อมข้อความ
  React.useEffect(() => {
    const onExpired = (e: Event) => {
      setSaleUser(null);
      setSessionNotice(String((e as CustomEvent<string | undefined>).detail ?? ''));
      setSessionExpired(true);
      setSelectedRooms([]);
      resetRoomsCache(); // ข้อมูลห้องในหน่วยความจำถูกล้างโดย effect ที่ดูผู้ใช้ (ด้านล่าง) หน้าล็อกอินจะขึ้นแทน
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // ตอนเปิดแอปพร้อมผู้ใช้ที่จำไว้ ตรวจโทเค็นกับเซิร์ฟเวอร์ครั้งเดียว (401 → เหตุการณ์ด้านบนจัดการ)
  React.useEffect(() => {
    if (saleUser && getToken()) apiFetch<{ user?: { mustChangePassword?: boolean; avatar?: string | null; agencyName?: string | null; phone?: string | null; email?: string | null } }>("/api/auth/me").then((r) => {
      if (r?.user?.mustChangePassword) setMustChangePassword(true);
      // รูปโปรไฟล์และข้อมูลติดต่อ (เบอร์/อีเมล ใช้เติมในใบเสนอราคา) อาจเปลี่ยนจากเครื่องอื่น/โดยผู้ดูแล — ตามค่าล่าสุดจากเซิร์ฟเวอร์
      if (r?.user) {
        const me = r.user;
        setSaleUser((u) => (u && ((u.avatar ?? null) !== (me.avatar ?? null) || (u.phone ?? null) !== (me.phone ?? null) || (u.email ?? null) !== (me.email ?? null) || (u.agencyName ?? null) !== (me.agencyName ?? null))
          ? { ...u, avatar: me.avatar ?? null, phone: me.phone ?? null, email: me.email ?? null, agencyName: me.agencyName ?? null }
          : u));
      }
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [showProjectDashboardModal, setShowProjectDashboardModal] = useState(false);
  const [agencyAssignedProjects, setAgencyAssignedProjects] = useState<AgencyProjectPermission[]>([]);
  const [userPermissions, setUserPermissions] = useState<UserPermissionConfig | null>(null);

  const [lastLocalUpdate, setLastLocalUpdate] = useState<
    Record<string, number>
  >({});


  const [agencyPermissionsLoaded, setAgencyPermissionsLoaded] = useState(false);
  
  useEffect(() => {
    // เอเจนซี่อ่านได้เฉพาะสิทธิ์ของตัวเอง ผู้ดูแลอ่านได้ทั้งตาราง
    // ต้องรอให้โหลดเสร็จก่อนค่อยกรองห้อง ไม่งั้นเอเจนซี่จะเห็นหน้าว่างค้างอยู่
    setAgencyPermissionsLoaded(false);
    if (!saleUser) return; // ยังไม่ล็อกอิน = ไม่มีอะไรให้โหลด
    const load = saleUser?.isAgency ? syncMyAgencyPermissions(saleUser.id) : syncAgencyPermissionsFromFirebase();
    load.catch(() => { /* ไม่มีสิทธิ์อ่านตารางรวมก็ไม่เป็นไร */ }).finally(() => setAgencyPermissionsLoaded(true));
  }, [saleUser]);

  // Fetch user permissions when logged in
  useEffect(() => {
    if (saleUser?.id) {
      getUserPermissionsFromFirebase(saleUser.id).then(data => { if(data) { setUserPermissions(data); } }).catch(e => console.warn('Firebase user permissions sync warning (ignored)'));
    }
  }, [saleUser]);

  const visibleRooms = useMemo(() => {
    let filtered = rooms;
    if (saleUser && userPermissions) {
      filtered = filterRoomsByUserPermission(rooms, userPermissions, activeProject);
    } else if (!saleUser) {
      filtered = rooms.filter(r => {
        const projType = getProjectType(r);
        if (activeProject !== 'ALL' && projType !== activeProject) return false;
        if (projType === "loveit") {
          const b = String(r.Building || "").toUpperCase().trim();
          if (b === "C" || b === "D" || b === "BUILDING C" || b === "BUILDING D") {
            return false;
          }
        }
        return true;
      });
    } else if (saleUser.isAgency) {
      filtered = filterUnitsByAgencyPermission(rooms, saleUser.id, activeProject);
    }
    return filtered;
  }, [rooms, saleUser, activeProject, userPermissions, agencyPermissionsLoaded]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showStatusLegend, setShowStatusLegend] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmCountdown, setConfirmCountdown] = useState<number | null>(null);
  const [lockedBuildingAlert, setLockedBuildingAlert] = useState<string | null>(
    null,
  );

  // Timer effect for countdown
  useEffect(() => {
    if (confirmCountdown === null) return;
    if (confirmCountdown <= 0) {
      setConfirmCountdown(null);
      setBookingStep("success");
      setSelectedRooms([]);
      loadData();
      return;
    }
    const timer = setTimeout(() => {
      setConfirmCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [confirmCountdown]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.error(
          `Error attempting to enable full-screen mode: ${err.message} (${err.name})`,
        );
      });
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const data = await fetchRooms();

      if (!Array.isArray(data)) {
        setIsLoading(false);
        return;
      }

      // Filter out B216 as requested
      const filteredData = data.filter(r => String(r.Room).trim().toUpperCase() !== "B216");

      const now = new Date().getTime();
      setRooms((prevRooms) => {
        return filteredData.map((room) => {
          // 1. Revert stale Pending/Waiting Payment status (10 min client-side logic)
          if (room.Status === "Pending" || room.Status === "Waiting Payment") {
            const updateTime = new Date(
              room.LastUpdate || room.BookingTime || "",
            ).getTime();
            const diffMins = (now - updateTime) / (1000 * 60);
            if (!isNaN(updateTime) && diffMins > 10) {
              return { ...room, Status: "Available" as const };
            }
          }

          // 2. Prevent stale sync overwriting recent local updates (30 second grace period)
          const localUpdateTime = lastLocalUpdate[room.Room];
          if (localUpdateTime && now - localUpdateTime < 30000) {
            // Find the current local room to keep its status
            const localRoom = prevRooms.find((r) => r.Room === room.Room);
            if (localRoom) {
              return {
                ...room,
                Status: localRoom.Status,
                Customer: localRoom.Customer,
                Mobile: localRoom.Mobile,
              };
            }
          }

          return room;
        });
      });

      setLastSync(new Date());
      setIsLoading(false);
    } catch (error) {
      console.error("Failed to load data:", error);
      setIsLoading(false);
    }
  }, [lastLocalUpdate]);

  // Initial building selection and safety check for C/D
  useEffect(() => {
    if (visibleRooms.length > 0) {
      const buildings = [
        ...new Set(visibleRooms.map((r) => String(r.Building || "").trim())),
      ]
        .filter((b) => {
          const val = String(b || "")
            .trim()
            .toUpperCase();
          return val !== "" && val !== "LUMINA";
        })
        .sort();

      const currentB = String(selectedBuilding || "")
        .toUpperCase()
        .trim();
      // If none selected, or selected is LUMINA, pick the first available one
      if (!selectedBuilding || currentB === "LUMINA") {
        const firstValid = buildings[0];
        if (firstValid) setSelectedBuilding(firstValid);
      }
    }
  }, [visibleRooms.length, selectedBuilding, activeProject]);

  // ต้องล็อกอินก่อนถึงจะโหลดห้องได้ — ไม่ล็อกอิน = ล้างข้อมูลที่ค้างในหน่วยความจำ (กรณีออกจากระบบ/เซสชันหมดอายุ) แล้วขึ้นหน้าล็อกอิน
  useEffect(() => {
    if (!saleUser) {
      setRooms([]);
      setIsLoading(false);
      return;
    }
    loadData();
    const interval = setInterval(loadData, 15000); // Increased to 15s to be safer
    return () => clearInterval(interval);
  }, [loadData, saleUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // No longer persisting selected rooms to localStorage on purpose
  }, [selectedRooms]);

  useEffect(() => {
    // No longer persisting customer info to localStorage on purpose
  }, [customerInfo]);

  useEffect(() => {
    // No longer persisting booking step to localStorage on purpose
  }, [bookingStep]);

  /** หน้าซ้อนที่เปิดอยู่ (ใบเสนอราคา/รายการใบเสนอราคา/แดชบอร์ดโครงการ/ราคาตามชั้น) — เป็นส่วนหนึ่งของ "หน้า" ที่กด Back ย้อนกลับได้ */
  const navOverlay = showGlobalQuotation ? 'gq' : showQuotationList ? 'ql' : showProjectDashboardModal ? 'pd' : showPriceByFloor ? 'pf' : '';
  const navSnap = useMemo<NavSnap>(
    () => ({ p: activeProject, b: selectedBuilding, f: selectedFloor, r: selectedFloorRange, m: selectedMarinaFloor, o: navOverlay }),
    [activeProject, selectedBuilding, selectedFloor, selectedFloorRange, selectedMarinaFloor, navOverlay],
  );
  navSnapRef.current = navSnap;
  /** ก่อนเวลานี้ = เพิ่งเปิดแอป/เพิ่งย้อนกลับ ค่าที่เปลี่ยนตามมาให้เขียนทับรายการเดิม ไม่ต่อประวัติ */
  const settleUntil = React.useRef(Date.now() + 2500);
  const lastUserInput = React.useRef(0);

  // จำว่าผู้ใช้เพิ่งกด/แตะ/พิมพ์ — แยกการเปลี่ยนหน้าโดยผู้ใช้ (ต่อประวัติ) ออกจากที่แอปเปลี่ยนเอง (เขียนทับ)
  useEffect(() => {
    const mark = () => { lastUserInput.current = Date.now(); };
    const evs = ['pointerdown', 'keydown', 'touchstart'] as const;
    evs.forEach((e) => document.addEventListener(e, mark, true));
    return () => evs.forEach((e) => document.removeEventListener(e, mark, true));
  }, []);

  // ย้อนกลับ/เดินหน้า (หรือเรามีรายการประวัติใหม่) → ถ้าไปหน้าที่ต่างจากที่เห็น ให้คืนแท็บ/อาคาร/ชั้นตามสแนปช็อตของรายการนั้น
  useEffect(() => {
    const st = readNavState(location.state);
    if (!st.nav) { entryNav.current = null; return; }
    const known = entryNav.current;
    entryNav.current = st.nav;
    if (!known || snapKey(known) === snapKey(st.nav)) return;
    const n = st.nav;
    settleUntil.current = Date.now() + 800;
    setActiveProject(n.p);
    setSelectedBuilding(n.b);
    setSelectedFloor(n.f);
    setShowGlobalQuotation(n.o === 'gq');
    setShowQuotationList(n.o === 'ql');
    setShowProjectDashboardModal(n.o === 'pd');
    setShowPriceByFloor(n.o === 'pf');
    // ช่วงชั้นถูกรีเซ็ตเป็น ALL เมื่อโครงการ/ชั้นเปลี่ยน — ตั้งหลังจากนั้นเพื่อให้ค่าที่คืนไม่ถูกทับ
    setTimeout(() => { setSelectedFloorRange(n.r); setSelectedMarinaFloor(n.m); }, 0);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // หน้าเปลี่ยน → บันทึกลงประวัติ (รอ 90 มิลลิวินาทีให้ค่าที่ตามมาจากการกดเดียวกัน เช่น เลือกอาคารแรกให้ นิ่งก่อน จะได้เป็นรายการเดียว)
  useEffect(() => {
    const t = setTimeout(() => {
      const plan = planNavSync({
        entry: entryNav.current,
        current: navSnap,
        recentUserInput: Date.now() - lastUserInput.current < 1500,
        settling: Date.now() < settleUntil.current,
      });
      if (plan === 'none') return;
      const url = window.location.pathname + window.location.search + window.location.hash;
      const depth = readNavState(locStateRef.current).roomDepth;
      const hasRoom = !!new URLSearchParams(window.location.search).get('room');
      const prev = entryNav.current;
      const here = readNavState(locStateRef.current);
      const overlayOpens = plan === 'push' && !!prev && !hasRoom && prev.o === '' && navSnap.o !== '' && snapKey({ ...prev, o: navSnap.o }) === snapKey(navSnap);
      if (plan === 'push' && prev && !hasRoom && prev.o !== '' && navSnap.o === '' && here.back === snapKey(navSnap)) {
        // ปิดหน้าซ้อนด้วย X → ถอยกลับรายการก่อนเปิดมัน (ไม่ต่อประวัติ กด Back แล้วหน้าซ้อนจะไม่เด้งกลับมา)
        entryNav.current = navSnap;
        navigate(-1);
        return;
      }
      // เปลี่ยนหน้าขณะหน้าต่างห้องเปิดอยู่ นับเป็นขั้นของการเปิดห้อง เพื่อให้ปิดหน้าต่างแล้วถอยกลับถึงหน้าเดิมในครั้งเดียว
      const nextDepth = plan === 'push' ? (hasRoom && depth > 0 ? depth + 1 : 0) : depth;
      entryNav.current = navSnap;
      navigate(url, { replace: plan === 'replace', state: { nav: navSnap, roomDepth: nextDepth, back: overlayOpens ? snapKey(prev) : plan === 'replace' ? here.back : undefined } });
    }, 90);
    return () => clearTimeout(t);
  }, [navSnap]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * เปิดห้อง — เขียน ?project=&room= ลง URL ด้วย เพื่อให้คัดลอกลิงก์ส่งต่อได้ และเพิ่มรายการประวัติ
   * กด Back (หรือปุ่มย้อนกลับของมือถือ) จะปิดหน้าต่างห้องแล้วกลับหน้าที่เปิดมา / ห้องก่อนหน้า ไม่ออกนอกแอป
   * เขียน state กับ URL พร้อมกันในจังหวะเดียว (React รวม setState ของ handler เดียวให้อยู่แล้ว)
   * ไม่งั้น effect ที่คอยอ่าน URL จะเห็นว่า "ไม่มี room ใน URL แต่มีห้องเปิดอยู่" แล้วปิดห้องทิ้งทันที
   */
  const openRoom = useCallback((room: Room | null) => {
    setSelectedRoom(room);
    if (!room) return;
    const next: Record<string, string> = { project: getProjectType(room), room: String(room.Room ?? '') };
    if (viewMode !== 'seller') next.view = viewMode;
    const depth = readNavState(locStateRef.current).roomDepth;
    const hasRoom = !!new URLSearchParams(window.location.search).get('room');
    // ลิงก์ตรงมาที่ห้อง (รายการประวัติแรกมี ?room= อยู่แล้ว ไม่ได้เกิดจากการเปิดห้อง) → เปลี่ยนห้องในรายการเดิม ไม่งั้นปิดแล้วห้องแรกจะเด้งกลับมา
    const replaceEntry = hasRoom && depth === 0;
    setSearchParams(next, { replace: replaceEntry, state: { nav: navSnapRef.current ?? undefined, roomDepth: replaceEntry ? 0 : hasRoom ? depth + 1 : 1 } });
  }, [viewMode, setSearchParams]);

  const closeRoom = useCallback(() => {
    const steps = roomCloseSteps(locStateRef.current);
    const hasRoom = !!new URLSearchParams(window.location.search).get('room');
    const next: Record<string, string> = {};
    if (viewMode !== 'seller') next.view = viewMode;
    if (steps > 0 && hasRoom) {
      // ถอยกลับถึงรายการก่อนเปิดห้อง — ห้องปิดเองเมื่อ URL ไม่มี ?room= (ไม่สั่งปิดตรงๆ เพราะ URL ยังมี room อยู่ แล้วเอฟเฟกต์ลิงก์ห้องจะเปิดกลับมา)
      navigate(-steps);
      // กันพลาด: ถ้าประวัติไม่ได้พาออกจาก ?room= (เช่น ผู้ใช้กดย้อนกลับซ้อนกัน) ปิดเองแล้วเขียน URL ใหม่
      setTimeout(() => {
        if (!new URLSearchParams(window.location.search).get('room')) return;
        setSelectedRoom(null);
        setSearchParams(next, { replace: true, state: { nav: navSnapRef.current ?? undefined, roomDepth: 0 } });
      }, 500);
      return;
    }
    setSelectedRoom(null);
    setSearchParams(next, { replace: true, state: { nav: navSnapRef.current ?? undefined, roomDepth: 0 } });
  }, [viewMode, setSearchParams, navigate]);

  /**
   * URL → หน้าจอ: มี ?room= มาก็เปิดห้องนั้นให้ (ลิงก์ที่ส่งต่อกัน, QR, ลิงก์จาก AI agent)
   *
   * ค้นจาก visibleRooms ที่กรองสิทธิ์แล้ว ไม่ใช่ rooms ทั้งหมด — ลิงก์ต้องไม่พาข้ามสิทธิ์ที่ตั้งไว้
   * ไม่พบห้องก็ไม่ล้าง URL ทิ้ง เพราะอาจเป็นแค่ข้อมูลยังโหลดไม่เสร็จ รอบถัดไปที่ rooms มาจะเจอเอง
   */
  const prevRoomParam = React.useRef(roomParam);
  useEffect(() => {
    const previousRoomParam = prevRoomParam.current;
    prevRoomParam.current = roomParam;

    // ตรรกะอยู่ใน lib/roomLink.ts (ฟังก์ชันบริสุทธิ์ + มีเทสคุมกับดักทั้งสามข้อ)
    const next = resolveRoomLink({
      roomParam,
      projectParam,
      previousRoomParam,
      openRoomCode: selectedRoom?.Room ?? null,
      activeProject,
      knownProjects: PROJECTS.map((p) => p.id),
      rooms: visibleRooms,
      codeOf: (r) => String(r.Room ?? ''),
      projectOf: (r) => getProjectType(r),
    });

    if (next.action === 'close') setSelectedRoom(null);
    else if (next.action === 'open') setSelectedRoom(next.room);
    else if (next.action === 'switchProject') {
      setActiveProject(next.project);
      setSelectedBuilding("ALL");
    }
  }, [roomParam, projectParam, visibleRooms, selectedRoom, activeProject]);

  const toggleRoomSelection = (room: Room) => {
    // All booking functions are closed.
    // Instead of selecting the room for booking, simply open its details.
    if (saleUser && !hasPermission("inventory.unit_detail")) return; // ผู้เยี่ยมชมที่ยังไม่ล็อกอินยังเปิดดูได้เหมือนเดิม
    openRoom(room);
  };

  const handleUpdateStatus = async (roomId: string, data: any) => {
    // Mark as locally updated to prevent sync overwrite
    setLastLocalUpdate((prev) => ({ ...prev, [roomId]: new Date().getTime() }));

    const success = await updateRoomStatus(roomId, data);
    if (success) {
      setRooms((prev) =>
        prev.map((r) =>
          r.Room === roomId
            ? { ...r, ...data, LastUpdate: new Date().toISOString() }
            : r,
        ),
      );
      closeRoom();
    }
  };

  const currentProject = PROJECTS.find((p) => p.id === activeProject)!;

  // Dynamic filter options based on actual data
  const dynamicBuildings = useMemo(() => {
    // We want the building tabs to show ALL buildings for the active project, EVEN IF filteredRooms is empty for some of them.
    // Otherwise, when user selects price filter, the tabs for other buildings disappear!
    // So we use visibleRooms instead of filteredRooms to generate the TABS.
    let buildings = [
      ...new Set(
        visibleRooms
          .filter(r => activeProject === "ALL" ? getProjectType(r) !== "lumina" : getProjectType(r) === activeProject)
          .map((r) => String(r.Building || "").toUpperCase().trim())
      )
    ].filter((b) => b !== "" && b !== "LUMINA" && b !== "HOUSE").sort() as string[];

    if (activeProject === "olympus" && buildings.length === 0) {
      return ['APOLLO', 'BARCELON', 'CORSICA', 'DELOS', 'EDEN', 'FLORENCE'];
    }
    if (activeProject === "harmonia" && buildings.length === 0) {
      return ['APUS', 'BELLA', 'CASTRO', 'DIAMOND'];
    }

    return buildings;
  }, [visibleRooms, activeProject, saleUser]);

  const dynamicFloors = useMemo(() => {
    if (activeProject === "other") {
      const projects = [
        ...new Set(
          visibleRooms.filter(r => {
            const projType = getProjectType(r);
            return projType === "other";
          }).map(r => {
            const p = String((r as any).Project || "").toUpperCase().trim();
            const b = String(r.Building || "").toUpperCase().trim();
            return p || b;
          })
        )
      ].filter(Boolean).sort() as string[];
      return projects;
    }

    const floors = [
      ...new Set(
        visibleRooms
          .filter(
            (r) =>
              (activeProject === "ALL" ? getProjectType(r) !== "lumina" : getProjectType(r) === activeProject) &&
              (!selectedBuilding ||
              selectedBuilding === "ALL" ||
              String(r.Building).trim().toUpperCase() ===
                String(selectedBuilding).trim().toUpperCase()),
          )
          .map((r) => String(r.Floor || "").trim()),
      ),
    ]
      .filter(Boolean)
      .sort((a: any, b: any) => {
        const na = parseInt(String(a));
        const nb = parseInt(String(b));
        if (!isNaN(na) && !isNaN(nb)) return na - nb;
        return String(a).localeCompare(String(b));
      }) as string[];
    return floors;
  }, [visibleRooms, selectedBuilding, activeProject]);

  /** คำค้นที่พิมพ์ → ข้อความค้นหา + ตัวกรองที่ระบบเข้าใจเอง ("2 bed under 4m foreign") */
  const smartQuery = useMemo(() => parseSmartQuery(globalSearchTerm), [globalSearchTerm]);
  const effectiveFilters = useMemo(() => mergeFilters(filters, smartQuery.filters), [filters, smartQuery]);
  const hasRefineFilters = !isEmptyFilters(effectiveFilters) || filterStatus !== "All";

  const filteredRooms = useMemo(() => {
    let result = visibleRooms;

    if (smartQuery.text) {
      // ค้นหาข้ามแท็บโครงการ ตึก ชั้น เพื่อให้พิมพ์เลขห้องแล้วเจอเสมอ
      // ตัวจับคู่อยู่ใน lib/roomSearch — รู้จักทั้งรหัสห้อง ตึก+รหัสห้อง ชื่อแบบห้อง และจำนวนห้องนอน
      // ตัวกรองราคา/ชนิด/โควตา/ขนาด/สถานะที่เปิดไว้ยังใช้ร่วมกับคำค้นได้ (ดูท้ายฟังก์ชัน)
      result = filterRoomsBySearch(result, smartQuery.text);
    } else if (activeProject === "ALL") {
      result = result.filter(r => getProjectType(r) !== "lumina");
      if (selectedBuilding !== "ALL") {
         result = result.filter(r => {
            const b = String(r.Building || "").toUpperCase().trim();
            const s = String(selectedBuilding).toUpperCase().trim();
            return b === s || b === `BUILDING ${s}` || b.endsWith(` ${s}`) || (s.startsWith("BARCELON") && b.startsWith("BARCELON"));
         });
      }
    } else if (activeProject === "loveit" || activeProject === "olympus" || activeProject === "other" || activeProject === "harmonia" || activeProject === "cgt") {
      result = result.filter((r) => {
        const b = String(r.Building || "")
          .toUpperCase()
          .trim();

        const projType = getProjectType(r);
        
        if (activeProject !== projType) return false;
        if (activeProject === "other") return true;

        if (selectedBuilding === "ALL") return true;
        const s = String(selectedBuilding).toUpperCase().trim();
        return b === s || b === `BUILDING ${s}` || b.endsWith(` ${s}`) ||
               (s.startsWith("BARCELON") && b.startsWith("BARCELON"));
      });
      if (selectedFloor !== "ALL") {
        if (activeProject === "other") {
          result = result.filter(r => {
             const p = String((r as any).Project || "").toUpperCase().trim();
             const b = String(r.Building || "").toUpperCase().trim();
             return (p || b) === selectedFloor; // selectedFloor is already uppercase from the dynamicFloors tabs
          });
          if (selectedFloor === MARINA_PROJECT_NAME && selectedFloorRange !== "ALL") {
            result = result.filter((r) => isInFloorRange(r, selectedFloorRange));
          }
        } else if (activeProject === "harmonia") {
          const sf = parseInt(String(selectedFloor), 10);
          result = result.filter((r) => harmoniaFloor(r) === sf);
        } else if (activeProject === "olympus") {
          const sf = parseInt(String(selectedFloor), 10);
          result = result.filter((r) => olympusFloor(r) === sf);
        } else {
          result = result.filter((r) => {
            const rf = String(r.Floor || "")
              .toUpperCase()
              .trim();
            const sf = String(selectedFloor).toUpperCase().trim();
            return rf === sf || rf === `FLOOR ${sf}` || rf === `F${sf}`;
          });
        }
      }
    } else {
      // For LUMINA, use Project field, Building keyword
      result = result.filter((r) => {
        const p = String((r as any).Project || "").toUpperCase();
        const b = String(r.Building || "")
          .toUpperCase()
          .trim();
        const room = String(r.Room || "").toUpperCase();

        const isLumina =
          p.includes("LUMINA") ||
          b.includes("LUMINA") ||
          b === "HOUSE" ||
          room.startsWith("L");

        return isLumina;
      });
    }

    // ตัวกรองชนิดห้องดูที่จำนวนห้องนอน ไม่ใช่ตัวอักษรในชื่อแบบห้อง (LOVEIT ชื่อแบบห้องเป็น "A · TYPE 009")
    // ราคา/ชนิด/โควตา/ขนาด อยู่ใน lib/roomFilters (มีเทส)
    result = applyRoomFilters(result, effectiveFilters);

    if (filterStatus !== "All") {
      // ตารางแปลงตัวเลือก → สถานะจริงอยู่ที่ STATUS_FILTERS ใน lib/utils (มีเทสคุมว่าตรงกับ ROOM_STATUSES)
      result = result.filter((r) => matchesStatusFilter(r.Status, filterStatus));
    }

    return result;
  }, [visibleRooms, activeProject, selectedBuilding, selectedFloor, selectedFloorRange, effectiveFilters, filterStatus, smartQuery]);

  /**
   * ผลค้นหาคร่อมหลายโครงการไหม
   *
   * ช่องค้นหาตั้งใจให้ข้ามแท็บโครงการ เพื่อให้พิมพ์เลขห้องแล้วเจอไม่ว่ายืนอยู่แท็บไหน
   * แต่ถ้าผลลัพธ์มาจากหลายโครงการแล้วยังไม่บอกชื่อโครงการ จะอ่านไม่ออกว่าห้องไหนของใคร
   */
  const searchSpansProjects = useMemo(() => {
    if (!smartQuery.text) return false;
    return new Set(filteredRooms.map((r) => String(r.Project || "").toUpperCase().trim())).size > 1;
  }, [filteredRooms, smartQuery]);

  const isMarinaTab = activeProject === "other" && selectedFloor === MARINA_PROJECT_NAME;
  /** โครงการที่รายงานราคา (Price by Floor / Price List) ใช้กับหน้าที่เปิดอยู่ — null = โครงการนี้ไม่มีรายงาน */
  const reportProject: ReportProjectId | null =
    activeProject === "loveit" || activeProject === "lumina" || activeProject === "olympus" || activeProject === "harmonia" ? activeProject : isMarinaTab ? "marina" : null;
  /** ชั้นของ Marina ในช่วงที่เลือก พร้อมจำนวนห้อง (เรียงจากชั้นล่างขึ้นบน) */
  const marinaFloorsInRange = useMemo(() => {
    if (!isMarinaTab || selectedFloorRange === "ALL") return [] as { floor: number; count: number }[];
    const range = MARINA_FLOOR_RANGES.find((x) => x.label === selectedFloorRange);
    if (!range) return [];
    const counts = new Map<number, number>();
    for (const r of visibleRooms) {
      // ห้องที่ถูกกลืนไปกับห้องรวมแล้วไม่ใช่ยูนิตบนผัง — ไม่นับ และไม่วางหมุดให้ (ดู marinaFloorRooms)
      if (!isMarinaRoom(r) || isInactiveMarinaRoom(r)) continue;
      const f = getRoomFloorNumber(r);
      if (f === null || f < range.from || f > range.to) continue;
      counts.set(f, (counts.get(f) || 0) + 1);
    }
    return [...counts.entries()].map(([floor, count]) => ({ floor, count })).sort((a, b) => a.floor - b.floor);
  }, [isMarinaTab, selectedFloorRange, visibleRooms]);

  useEffect(() => {
    if (!isMarinaTab || selectedFloorRange === "ALL") { setSelectedMarinaFloor(null); return; }
    setSelectedMarinaFloor((cur) =>
      cur !== null && marinaFloorsInRange.some((x) => x.floor === cur) ? cur : (marinaFloorsInRange[0]?.floor ?? null),
    );
  }, [isMarinaTab, selectedFloorRange, marinaFloorsInRange]);

  /**
   * ห้องของชั้นที่เลือก — ตัดห้องที่ถูกปิดออก
   * หลังรวมห้องตาม Mango ห้องที่ถูกกลืน ("2025") ยังอยู่ในฐานข้อมูลเพื่อไม่ให้ประวัติหาย
   * แต่ชี้ไปที่ตำแหน่งเดียวกับยูนิตรวม ("2024-2025") หมุดบนผังจึงทับกันพอดี
   */
  const marinaFloorRooms = useMemo(() => {
    if (selectedMarinaFloor === null) return [] as Room[];
    return filteredRooms.filter((r) => isMarinaRoom(r) && !isInactiveMarinaRoom(r) && getRoomFloorNumber(r) === selectedMarinaFloor);
  }, [filteredRooms, selectedMarinaFloor]);
  const marinaFloorMap = useMemo(
    () => (selectedMarinaFloor === null ? {} : getMarinaFloorMap(selectedMarinaFloor, marinaFloorRooms)),
    [selectedMarinaFloor, marinaFloorRooms],
  );

  // ห้องที่ใช้คิดโควตา TC+TQ / FQ: แท็บ Marina คิดจากห้อง Marina ทั้งโครงการ (ทุกชั้น), แท็บอื่นคิดจาก LOVEIT เท่านั้น
  const isQuotaRoom = useCallback(
    (r: Room) => (isMarinaTab ? isMarinaRoom(r) : getProjectType(r) === "loveit"),
    [isMarinaTab],
  );

  const stats = useMemo(() => {
    const condoRooms = (isMarinaTab ? rooms : visibleRooms).filter(isQuotaRoom);

    return condoRooms.reduce(
      (acc, room) => {
        const status = room.Status;
        acc[status]++;
        acc.total++;

        // ห้องที่ไม่ว่างทุกสถานะ (Reserved/Pending/Waiting Payment/Booked) นับเข้าโควตา — กติกากลางอยู่ที่ lib/quota
        const area = roomArea(room);
        if (countsTowardQuota(status)) {
          const kind = quotaKindOf(room.Quota);
          if (kind === "FQ") acc.fqArea += area;
          else if (kind === "THAI") acc.tcTqArea += area;
        }

        acc.totalArea += area;

        return acc;
      },
      {
        Available: 0,
        Reserved: 0,
        Pending: 0,
        "Waiting Payment": 0,
        Booked: 0,
        total: 0,
        fqArea: 0,
        tcTqArea: 0,
        totalArea: 0,
      } as any,
    );
  }, [visibleRooms, rooms, isMarinaTab, isQuotaRoom]);

  const selectedFQArea = useMemo(() => {
    return selectedRooms.reduce((acc, room) => {
      if (!isQuotaRoom(room)) return acc;

      const q = String(room.Quota || "")
        .toUpperCase()
        .trim();
      if (q === "FQ" || q.includes("FOREIGN")) {
        const area =
          Number(room.SizeValue) ||
          parseFloat(String(room.Size || "").replace(/[^0-9.]/g, "")) ||
          0;
        return acc + area;
      }
      return acc;
    }, 0);
  }, [selectedRooms, isQuotaRoom]);

  const fqPercentage =
    stats.totalArea > 0
      ? ((stats.fqArea + selectedFQArea) / stats.totalArea) * 100
      : 0;
  const fqLimit = 49;
  const isFQQuotaFull = fqPercentage >= fqLimit;

  const selectedTcTqArea = useMemo(() => {
    return selectedRooms.reduce((acc, room) => {
      if (!isQuotaRoom(room)) return acc;

      const q = String(room.Quota || "")
        .toUpperCase()
        .trim();
      if (q === "TC" || q === "TQ" || q.includes("THAI")) {
        const area =
          Number(room.SizeValue) ||
          parseFloat(String(room.Size || "").replace(/[^0-9.]/g, "")) ||
          0;
        return acc + area;
      }
      return acc;
    }, 0);
  }, [selectedRooms, isQuotaRoom]);

  const tcTqPercentage =
    stats.totalArea > 0
      ? ((stats.tcTqArea + selectedTcTqArea) / stats.totalArea) * 100
      : 0;
  const tcTqLimit = 51;
  const isTcTqFull = tcTqPercentage >= tcTqLimit;

  const buildingMap = useMemo(() => {
    if (activeProject === "loveit") {
      return LOVEIT_MAP[selectedBuilding]?.[selectedFloor] || {};
    }
    if (activeProject === "lumina") {
      return LUMINA_MAP;
    }
    return {};
  }, [activeProject, selectedBuilding, selectedFloor]);

  /** ล็อกอินสำเร็จ: ตั้งผู้ใช้ แล้วหน้าหลักจะแทนหน้าล็อกอินและเริ่มโหลดข้อมูลเอง */
  const handleLoggedIn = (user: SaleUser) => {
    setSaleUser(user);
    setMustChangePassword(!!user.mustChangePassword);
    setSessionExpired(false);
    setSessionNotice('');
    resetRoomsCache();
    setIsLoading(true); // ขึ้นหน้าโหลดจนกว่าข้อมูลรอบแรกจะมา (effect ที่ดูผู้ใช้เป็นคนเริ่มโหลดให้)

    if (user.isAdmin) {
      setViewMode("user-manager");
    }
    if (user.isAgency) {
      const assigned = getAssignedProjectsForAgency(user.id);
      setAgencyAssignedProjects(assigned);

      if (assigned.length === 1) {
        const soleProject = assigned[0].project_id;
        setActiveProject(soleProject);
        Promise.resolve(localStorage.getItem('app_token') || '').then(token => {
          fetch('/api/project/select', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ agency_id: user.id, project_id: soleProject })
          }).catch((err) => console.warn(err));
        });
      } else {
        setShowProjectDashboardModal(true);
      }
    }
  };

  if (isLoading) {
    return <SplashScreen />;
  }

  // ต้องล็อกอินก่อนถึงจะเห็นห้อง ราคา หรือข้อมูลลูกค้าได้ — ยังไม่ล็อกอิน (หรือเซสชันหมดอายุ) = หน้าล็อกอินอย่างเดียว
  if (!saleUser) {
    return (
      <LoginPage
        notice={sessionExpired ? t(sessionNotice || SESSION_EXPIRED_MESSAGE) : undefined}
        onLogin={handleLoggedIn}
      />
    );
  }

  const hasPermission = (fnId: string) => {
    if (saleUser?.isAdmin) return true; // Admins can do everything
    if (!saleUser) return false;
    if (!userPermissions) return !fnId.startsWith("admin."); // ยังไม่ได้ตั้งสิทธิ์ = ใช้งานฟีเจอร์ทั่วไปได้ ยกเว้นหมวด Administration
    return !!userPermissions.functions[fnId];
  };

  /**
   * โหมดตรวจสอบ (Audit): เห็นทุกเมนูและทุกข้อมูล แต่แก้ไขอะไรไม่ได้
   * เซิร์ฟเวอร์เป็นคนบังคับจริง (server/lib/readOnly.ts) ตรงนี้แค่ปิดปุ่มไม่ให้ผู้ใช้เข้าไปเจอ 403
   */
  const isAuditMode = isReadOnlyConfig(userPermissions);
  const canWrite = (fnId: string) => !isAuditMode && hasPermission(fnId);
  /** เหมือน canWrite แต่ใช้กับจุดที่เดิมเช็คธงตรง ๆ (ไม่มีสิทธิ์ที่ตั้งไว้ = ทำไม่ได้) */
  const canWriteFlag = (fnId: string) => !isAuditMode && (!!saleUser?.isAdmin || !!userPermissions?.functions?.[fnId]);

  /**
   * หน้าจอของ Agency แยกจากพนักงาน: เห็นเฉพาะโครงการที่ได้รับมอบหมาย (แท็บโครงการ + ตัวกรองโครงการ)
   * พนักงาน = เห็นทุกแท็บเหมือนเดิม (ข้อมูลห้องยังถูกกรองด้วยสิทธิ์ที่เซิร์ฟเวอร์เหมือนเดิม ตรงนี้คือการแสดงผลเท่านั้น)
   */
  const agencyProjectIds = saleUser?.isAgency ? new Set(getAssignedProjectsForAgency(saleUser.id).map((p) => p.project_id)) : null;
  const showProjectTab = (projectId: string) => !agencyProjectIds || agencyProjectIds.has(projectId);

  /** เปิดโครงการที่เลือก (ใช้ทั้งการ์ดราคาเริ่มต้นบน Home และตัวเลือกโครงการในแผงตัวกรอง) */
  const goToProject = (p: StartingPrice) => {
    setActiveProject(p.tab);
    setSelectedBuilding("ALL");
    setSelectedFloor(p.tab === "other" && p.tabName ? p.tabName : "ALL");
    setViewMode("seller");
  };
  const projectKeyOf = (p: StartingPrice) => `${p.tab}|${p.tabName ?? ""}`;
  const filterProjects = STARTING_PRICES.filter((p) => showProjectTab(p.tab)).map((p) => ({ key: projectKeyOf(p), label: p.label }));
  const currentProjectKey = activeProject === "ALL" ? "ALL" : activeProject === "other" ? `other|${selectedFloor}` : `${activeProject}|`;
  const onFilterProjectChange = (key: string) => {
    if (key === "ALL") {
      setActiveProject("ALL");
      setSelectedBuilding("ALL");
      setSelectedFloor("ALL");
      setViewMode("seller");
      return;
    }
    const hit = STARTING_PRICES.find((p) => projectKeyOf(p) === key);
    if (hit) goToProject(hit);
  };
  const clearAllFilters = () => {
    setFilters(EMPTY_FILTERS);
    setFilterStatus("All");
    // เอาส่วนที่ระบบแปลงเป็นตัวกรอง (ราคา/โควตา) ออกจากคำค้นด้วย เหลือแต่คำค้นหาห้องจริง ๆ
    if (smartQuery.understood.length) setGlobalSearchTerm(smartQuery.text);
  };

  return (
    <div className="app-shell flex flex-col overflow-hidden font-sans relative print:h-auto print:overflow-visible print:bg-white">
      {season && <SeasonalDecor season={season} />}
      {/* โหมดตรวจสอบ (Audit) — บอกให้ชัดว่าดูได้อย่างเดียว จะได้ไม่งงว่าทำไมกดแก้ไขไม่ได้ */}
      {isAuditMode && (
        <div className="shrink-0 bg-amber-100 border-b border-amber-300 text-amber-900 text-xs font-bold px-4 py-1.5 flex items-center justify-center gap-2 print:hidden">
          <Eye size={14} />
          {lang === "th" ? "โหมดตรวจสอบ (Audit) — ดูข้อมูลได้ทุกส่วน แต่แก้ไข เพิ่ม หรือลบอะไรไม่ได้" : "Audit mode — you can view everything but cannot edit, add or delete anything"}
        </div>
      )}
      {/* Locked Building Alert */}
      <AnimatePresence>
        {lockedBuildingAlert && (
          <motion.div
            key="locked-building-alert-overlay"
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => setLockedBuildingAlert(null)}
          >
            <motion.div
              key="locked-building-alert-content"
              className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl relative overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="absolute top-0 left-0 w-full h-2 bg-rose-500" />
              <div className="flex flex-col items-center text-center">
                <div className="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center text-rose-500 mb-6 animate-pulse">
                  <Heart size={40} fill="currentColor" />
                </div>
                <h3 className="text-2xl font-display font-black text-rose-600 mb-2 uppercase tracking-tight">
                  Coming Joy
                </h3>
                <p className="text-slate-500 font-medium mb-8">
                  Building {lockedBuildingAlert} is preparing for a grand
                  reveal. Stay tuned for something special!
                </p>
                <button
                  onClick={() => setLockedBuildingAlert(null)}
                  className="w-full bg-slate-900 text-white py-4 rounded-2xl font-display font-black text-sm uppercase tracking-widest hover:bg-slate-800 transition-colors"
                >
                  Acknowledged
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {viewMode !== "map-editor" && viewMode !== "manager" && (
        <>
          {/* TOPBAR */}
          <header className="flex items-center justify-between px-5 h-[68px] bg-white border-b border-slate-200 shrink-0 gap-3 print:hidden">
            <div
              className="flex items-center gap-4 cursor-pointer hover:opacity-80 transition-opacity"
              onClick={() => setViewMode("seller")}
            >
              <img
                src="/favicon.jpg"
                alt="Logo"
                className="h-[63px] w-auto"
                referrerPolicy="no-referrer"
              />
              <div className="hidden lg:block">
                <h1 className="text-lg font-black text-slate-900 tracking-tight leading-none font-display">
                  Chaithanin Co.,LTD
                </h1>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                  {saleUser?.isAgency ? "Agency Portal" : "Property Management"}
                </p>
              </div>
            </div>

            {/* FILTERS */}
            <div className="hidden sm:flex ml-4 lg:ml-8 flex-1 items-center gap-2 overflow-x-auto scrollbar-none scroll-fade-x pb-1 pr-6">
              <div className="relative flex items-center bg-slate-50 border border-slate-200 rounded-xl h-9 px-2 overflow-hidden w-28 lg:w-32 shrink-0 focus-within:border-[#c9a84c] focus-within:ring-1 focus-within:ring-[#c9a84c]">
                <Search size={14} className="text-slate-400 mr-2 shrink-0" />
                <input 
                  type="text" 
                  placeholder="Unit ID..." 
                  value={globalSearchTerm}
                  onChange={(e) => setGlobalSearchTerm(e.target.value)}
                  className="w-full bg-transparent text-xs font-bold text-slate-700 outline-none placeholder:text-slate-400"
                />
              </div>
              <RoomFilterButton
                filters={filters}
                onChange={setFilters}
                status={filterStatus}
                onStatusChange={setFilterStatus}
                projects={filterProjects}
                projectKey={currentProjectKey}
                onProjectChange={onFilterProjectChange}
                resultCount={filteredRooms.length}
              />
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="pl-3 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-xl h-9 text-xs font-bold text-slate-700 outline-none cursor-pointer focus:border-[#c9a84c] focus:bg-white focus:ring-1 focus:ring-[#c9a84c] transition-colors"
              >
                <option value="All">{t("All Status")}</option>
                <option value="Available">{t("Available Only")}</option>
                <option value="Reserved">{t("Reserved")}</option>
                <option value="Pending">{t("Pending")}</option>
                <option value="Sold">{t("Sold")}</option>
              </select>
              
              <select
                value={activeProject}
                onChange={(e) => {
                  setActiveProject(e.target.value);
                  setSelectedBuilding("ALL");
                }}
                className="pl-3 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-xl h-9 text-xs font-bold text-slate-700 outline-none cursor-pointer focus:border-[#c9a84c] focus:bg-white focus:ring-1 focus:ring-[#c9a84c] transition-colors"
              >
                <option value="ALL">All Project</option>
                {PROJECTS.filter((p) => showProjectTab(p.id)).map(p => (
                   <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>

              <select
                value={selectedBuilding}
                onChange={(e) => setSelectedBuilding(e.target.value)}
                className="pl-3 pr-8 py-1.5 bg-slate-50 border border-slate-200 rounded-xl h-9 text-xs font-bold text-slate-700 outline-none cursor-pointer focus:border-[#c9a84c] focus:bg-white focus:ring-1 focus:ring-[#c9a84c] transition-colors max-w-[120px] truncate"
              >
                <option value="ALL">All Building</option>
                {dynamicBuildings.map(b => (
                   <option key={`flt-bldg-${b}`} value={b}>
                     {activeProject === 'olympus' || activeProject === 'harmonia' || activeProject === 'cgt' 
                       ? (b.startsWith('BUILDING ') ? b.replace('BUILDING ', 'Building ') : b) 
                       : `Building ${b}`}
                   </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              {/* Sync Status Indicator */}
              <div className="hidden lg:flex items-center gap-2 mr-2 border-r border-slate-200 pr-4">
                <span className="text-[10px] text-slate-400 font-medium">
                  {t("Last sync")}: {lastSync.toLocaleTimeString([])}
                </span>
                <button
                  onClick={loadData}
                  disabled={isLoading}
                  className="p-1 px-2 text-slate-400 hover:text-emerald-500 hover:bg-emerald-50 rounded transition-colors flex items-center gap-1"
                  title="Refresh Now"
                >
                  <RefreshCcw size={12} className={isLoading ? "animate-spin" : ""} />
                  <span className="text-[10px] font-bold">{t("Refresh")}</span>
                </button>
              </div>

              {saleUser?.isAgency && (
                <button
                  onClick={() => {
                    const assigned = getAssignedProjectsForAgency(saleUser.id);
                    setAgencyAssignedProjects(assigned);
                    setShowProjectDashboardModal(true);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#c9a84c]/10 text-[#c9a84c] border border-[#c9a84c]/30 rounded-xl font-bold text-xs hover:bg-[#c9a84c] hover:text-slate-950 transition-all shadow-xs"
                  title="Switch Active Project"
                >
                  <Compass size={14} />
                  <span>Switch Project</span>
                </button>
              )}

              {saleUser?.isAgency && <MaterialsRequisitionButton />}

              {/* Status Legend Dropdown */}
              <div className="relative z-50">
                <button
                  onClick={() => setShowStatusLegend(!showStatusLegend)}
                  className="px-4 py-1.5 rounded-lg font-display font-black text-xs bg-[#c9a84c] text-slate-900 hover:bg-[#b0923e] transition-colors flex items-center gap-2 shadow-sm"
                >
                  <span className="w-2 h-2 rounded-full bg-slate-900 animate-pulse" />
                  {t("Status")}
                  <ChevronDown size={14} className={cn("transition-transform", showStatusLegend && "rotate-180")} />
                </button>
                
                <AnimatePresence>
                  {showStatusLegend && (
                    <motion.div
                      key="status-legend-panel-top"
                      initial={{ opacity: 0, y: -10, scale: 0.95, originY: "top" }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -10, scale: 0.95 }}
                      className="absolute right-0 top-full mt-2 flex flex-col gap-1.5 min-w-[140px]"
                    >
                      {[
                        { color: "bg-[#00e676]", label: t("Available") },
                        { color: "bg-[#ff7a1a]", label: t("Reserved") },
                        { color: "bg-[#ffab40]", label: t("Pending") },
                        { color: "bg-[#ffd740]", label: t("Waiting Payment") },
                        { color: "bg-[#ff5252]", label: t("Booked") },
                      ].map((item) => (
                        <div
                          key={`legend-item-${item.label}`}
                          className={cn(
                            "flex items-center gap-2 px-3 py-2 border shadow-lg backdrop-blur-md transition-all duration-300",
                            activeProject === "lumina" ? "rounded-lg" : "rounded-full",
                            "bg-white border-slate-200 text-slate-900",
                          )}
                        >
                          <div
                            className={cn(
                              "w-3 h-3 shadow-sm",
                              item.color,
                              activeProject === "lumina" ? "rounded-none" : "rounded-full",
                            )}
                          />
                          <span className="text-[9px] font-black uppercase tracking-widest">
                            {item.label}
                          </span>
                        </div>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="relative z-50">
                <button
                  onClick={() => setIsHeaderMenuOpen(!isHeaderMenuOpen)}
                  className="px-3 py-1.5 rounded-lg font-display font-bold text-xs bg-slate-900 text-white hover:bg-slate-800 transition-colors flex items-center gap-2"
                >
                  {saleUser ? <UserAvatar user={saleUser} size={20} className="ring-1 ring-white/40" /> : <Menu size={14} />}
                  {t("Menu")}
                  <ChevronDown size={14} className={cn("transition-transform", isHeaderMenuOpen && "rotate-180")} />
                </button>

                <AnimatePresence>
                  {isHeaderMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="absolute right-0 top-full mt-2 w-56 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden py-2 flex flex-col"
                    >
                      <button
                        onClick={
                          async () => {
                            setToken(null);
                            setSaleUser(null);
                            setSelectedRooms([]);
                            resetRoomsCache();
                            if (viewMode === "manager" || viewMode === "map-editor")
                              setViewMode("seller");
                            setIsHeaderMenuOpen(false);
                          }
                        }
                        className="px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 text-slate-700 w-full"
                      >
                        {saleUser ? (
                          <UserAvatar user={saleUser} size={20} />
                        ) : (
                          <UserIcon size={14} className="text-slate-400" />
                        )}
                        {saleUser ? `${saleUser.name} (${t("Logout")})` : t("Login")}
                      </button>
                      {saleUser && (
                        <button
                          onClick={() => { setShowProfilePicture(true); setIsHeaderMenuOpen(false); }}
                          className="px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 text-slate-700 w-full"
                        >
                          <Camera size={14} className="text-slate-400" />
                          {t("Profile Picture")}
                        </button>
                      )}
                      {saleUser && (
                        <button
                          onClick={() => { setShowChangePassword(true); setIsHeaderMenuOpen(false); }}
                          className="px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 text-slate-700 w-full"
                        >
                          <Key size={14} className="text-slate-400" />
                          {t("Change Password")}
                        </button>
                      )}
                      <div className="px-4 py-2 flex items-center gap-2 text-xs font-bold font-display text-slate-700">
                        <span className="text-slate-400 text-[10px] uppercase tracking-wider mr-1">{t("Language")}</span>
                        {(["en", "th"] as const).map((l) => (
                          <button
                            key={l}
                            onClick={() => setLang(l)}
                            className={cn(
                              "px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase",
                              lang === l ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-500 border-slate-200 hover:border-slate-400",
                            )}
                            aria-pressed={lang === l}
                          >
                            {l === "en" ? "EN" : "ไทย"}
                          </button>
                        ))}
                      </div>
                      <div className="px-4 py-2 flex items-center gap-1.5 flex-wrap text-xs font-bold font-display text-slate-700">
                        <span className="text-slate-400 text-[10px] uppercase tracking-wider mr-1">{t("Theme")}</span>
                        {SEASON_PREFS.map((sp) => (
                          <button
                            key={sp}
                            onClick={() => { setSeasonPref(sp); saveSeasonPref(sp); }}
                            className={cn(
                              "px-2 py-1 rounded-lg border text-[10px] font-black",
                              seasonPref === sp ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-500 border-slate-200 hover:border-slate-400",
                            )}
                            aria-pressed={seasonPref === sp}
                          >
                            {sp === "auto" ? t("Auto") : sp === "christmas" ? t("Christmas") : sp === "newyear" ? t("New Year") : t("Off")}
                          </button>
                        ))}
                      </div>

                      <div className="h-px bg-slate-100 my-1 w-full" />

                      {!saleUser?.isAgency && (
                        <>
                          <button
                            onClick={() => { setViewMode("seller"); setIsHeaderMenuOpen(false); }}
                            className={cn(
                              "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                              viewMode === "seller" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                            )}
                          >
                            🏠 {t("Dashboard")}
                          </button>

                          {hasPermission("inventory.view") && (
                            <button
                              onClick={() => { setViewMode("matrix"); setIsHeaderMenuOpen(false); }}
                              className={cn(
                                "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                viewMode === "matrix" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                              )}
                            >
                              <LayoutGrid size={14} className={viewMode === "matrix" ? "text-[#c9a84c]" : "text-slate-400"} />
                              Matrix Love IT
                            </button>
                          )}

                          {hasPermission("price.view") && (
                            <button
                              onClick={() => { setViewMode("report-matrix"); setIsHeaderMenuOpen(false); }}
                              className={cn(
                                "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                viewMode === "report-matrix" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                              )}
                            >
                              <LayoutGrid size={14} className={viewMode === "report-matrix" ? "text-[#c9a84c]" : "text-slate-400"} />
                              Price List Matrix
                            </button>
                          )}
                        </>
                      )}

                      {saleUser && (
                        <>
                          {!saleUser.isAgency && (
                            <>
                              <div className="h-px bg-slate-100 my-1 w-full" />
                              
                              {hasPermission("report.view") && (
                                <button
                                  onClick={() => { setViewMode("manager"); setIsHeaderMenuOpen(false); }}
                                  className={cn(
                                    "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                    viewMode === "manager" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                                  )}
                                >
                                  📊 {t("Executive")}
                                </button>
                              )}

                              {saleUser && hasPermission("admin.users") && (
                                <button
                                  onClick={() => { setViewMode("user-manager"); setIsHeaderMenuOpen(false); }}
                                  className={cn(
                                    "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                    viewMode === "user-manager" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                                  )}
                                >
                                  <Users size={14} className={viewMode === "user-manager" ? "text-emerald-500" : "text-slate-400"} />
                                  {t("Users & Permissions")}
                                </button>
                              )}

                              {/* สิทธิ์เอเจนซี่เป็นคนละเรื่องกับสิทธิ์ผู้ใช้: กำหนดว่าบัญชีเอเจนซี่เห็นโครงการไหนและยูนิตแบบไหน */}
                              {saleUser && hasPermission("admin.agency_permissions") && (
                                <button
                                  onClick={() => { setViewMode("agency-permissions"); setIsHeaderMenuOpen(false); }}
                                  className={cn(
                                    "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                    viewMode === "agency-permissions" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                                  )}
                                >
                                  <ShieldCheck size={14} className={viewMode === "agency-permissions" ? "text-emerald-500" : "text-slate-400"} />
                                  {t("Agency Permissions")}
                                </button>
                              )}

                              {saleUser && (saleUser.isAdmin || !!userPermissions?.functions?.["room.view"]) && (
                                <button
                                  onClick={() => { setViewMode("room-manager"); setIsHeaderMenuOpen(false); }}
                                  className={cn(
                                    "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                    viewMode === "room-manager" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                                  )}
                                >
                                  <ClipboardList size={14} className={viewMode === "room-manager" ? "text-[#c9a84c]" : "text-slate-400"} />
                                  {t("Room Management")}
                                </button>
                              )}

                              {saleUser && (saleUser.isAdmin || !!userPermissions?.functions?.["project.view"] || !!userPermissions?.functions?.["project.manage"]) && (
                                <button
                                  onClick={() => { setViewMode("project-manager"); setIsHeaderMenuOpen(false); }}
                                  className={cn(
                                    "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                    viewMode === "project-manager" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                                  )}
                                >
                                  <FolderKanban size={14} className={viewMode === "project-manager" ? "text-[#c9a84c]" : "text-slate-400"} />
                                  {t("Project Management")}
                                </button>
                              )}

                              {saleUser && hasPermission("admin.integrations") && (
                                <button
                                  onClick={() => { setViewMode("integrations"); setIsHeaderMenuOpen(false); }}
                                  className={cn(
                                    "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                    viewMode === "integrations" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                                  )}
                                >
                                  <KeyRound size={14} className={viewMode === "integrations" ? "text-[#c9a84c]" : "text-slate-400"} />
                                  {t("Integrations")}
                                </button>
                              )}

                              {saleUser && reportProject && hasPermission("price.view") && (
                                <button
                                  onClick={() => { setShowPriceByFloor(true); setIsHeaderMenuOpen(false); }}
                                  className="px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full text-slate-700"
                                >
                                  <FileText size={14} className="text-slate-400" />
                                  {t(reportProject === "lumina" ? "Price List" : "Price by Floor")}
                                </button>
                              )}

                              {saleUser && hasPermission("admin.audit") && (
                                <button
                                  onClick={() => { setViewMode("audit-log"); setIsHeaderMenuOpen(false); }}
                                  className={cn(
                                    "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                    viewMode === "audit-log" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                                  )}
                                >
                                  <ScrollText size={14} className={viewMode === "audit-log" ? "text-[#c9a84c]" : "text-slate-400"} />
                                  {t("Audit Log")}
                                </button>
                              )}

                              {saleUser && hasPermission("quotation.approve") && (
                              <button
                                onClick={() => { setViewMode("quotation-approvals"); setIsHeaderMenuOpen(false); }}
                                className={cn(
                                  "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                  viewMode === "quotation-approvals" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                                )}
                              >
                                📝 Quotation Approvals
                              </button>
                              )}

                              {hasPermission("report.view") && (
                              <button
                                onClick={() => { setViewMode("mango-data"); setIsHeaderMenuOpen(false); }}
                                className={cn(
                                  "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                  viewMode === "mango-data" ? "bg-slate-50 text-slate-900" : "text-slate-700"
                                )}
                              >
                                🥭 Mango Data
                              </button>
                              )}

                              <button
                                onClick={() => { setViewMode("map-editor"); setIsHeaderMenuOpen(false); }}
                                className={cn(
                                  "px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full",
                                  viewMode === "map-editor" ? "bg-slate-50 text-[#c9a84c]" : "text-slate-700"
                                )}
                              >
                                <Target size={14} className={viewMode === "map-editor" ? "text-[#c9a84c]" : "text-slate-400"} />
                                Room Mapper
                              </button>
                            </>
                          )}
                          
                          <div className="h-px bg-slate-100 my-1 w-full" />

                          {hasPermission("quotation.view") && (
                            <button
                              onClick={() => { setShowQuotationList(true); setIsHeaderMenuOpen(false); }}
                              className="px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full text-slate-700"
                            >
                              <ClipboardList size={14} className="text-[#c9a84c]" />
                              Quotation List
                            </button>
                          )}

                          {hasPermission("quotation.create") && (
                            <button
                              onClick={() => { setShowGlobalQuotation(true); setIsHeaderMenuOpen(false); }}
                              className="px-4 py-2 text-left text-xs font-bold font-display hover:bg-slate-50 flex items-center gap-2 w-full text-slate-700"
                            >
                              <FileText size={14} className="text-[#c9a84c]" />
                              {t("Quotation")}
                            </button>
                          )}
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </header>

          {!isOnline && (
            <div className="bg-amber-500 text-black text-[11px] font-black text-center py-1 px-3 print:hidden" role="status">
              {t("You are offline — showing the last loaded data")}
            </div>
          )}

          {/* MOBILE: search + status (the full filter bar is hidden below the sm breakpoint) */}
          {(viewMode === "seller" || viewMode === "matrix") && (
          <div className="sm:hidden flex items-center gap-2 px-3 py-2 bg-white border-b border-slate-200 print:hidden">
            <div className="relative flex items-center bg-slate-50 border border-slate-200 rounded-xl h-10 px-3 flex-1 focus-within:border-[#c9a84c] focus-within:ring-1 focus-within:ring-[#c9a84c]">
              <Search size={15} className="text-slate-400 mr-2 shrink-0" />
              <input
                type="text"
                placeholder="Unit ID..."
                value={globalSearchTerm}
                onChange={(e) => setGlobalSearchTerm(e.target.value)}
                className="w-full bg-transparent text-sm font-bold text-slate-700 outline-none placeholder:text-slate-400"
                aria-label="Search unit"
              />
            </div>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="pl-3 pr-7 h-10 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none"
              aria-label="Status filter"
            >
              <option value="All">{t("All Status")}</option>
              <option value="Available">{t("Available")}</option>
              <option value="Reserved">{t("Reserved")}</option>
              <option value="Pending">{t("Pending")}</option>
              <option value="Sold">{t("Sold")}</option>
            </select>
            <RoomFilterButton
              filters={filters}
              onChange={setFilters}
              status={filterStatus}
              onStatusChange={setFilterStatus}
              projects={filterProjects}
              projectKey={currentProjectKey}
              onProjectChange={onFilterProjectChange}
              resultCount={filteredRooms.length}
            />
          </div>
          )}

          {/* ตัวกรองที่เปิดอยู่ + จำนวนห้องที่เจอ (รวมสิ่งที่ระบบอ่านออกจากคำค้น) */}
          {(viewMode === "seller" || viewMode === "matrix") && (
            <RoomFilterSummary
              filters={filters}
              onChange={setFilters}
              status={filterStatus}
              onStatusChange={setFilterStatus}
              smart={smartQuery.understood}
              resultCount={filteredRooms.length}
              onClearAll={clearAllFilters}
            />
          )}

          {/* TABS */}
          <nav className="flex items-center px-3 sm:px-4 py-2 shrink-0 overflow-x-auto gap-3 transition-colors duration-500 bg-white border-b-2 border-slate-200 print:hidden">
            <div className="flex items-center gap-2.5 overflow-x-auto scrollbar-none py-1">
              {/* Home Icon */}
              <div
                className="flex flex-col items-center justify-center shrink-0 group cursor-pointer"
                onClick={() => {
                  setActiveProject("ALL");
                  setSelectedBuilding("ALL");
                  setSelectedFloor("ALL");
                  setViewMode("seller");
                }}
                title="Home"
              >
                <div
                  className={cn(
                    "transition-all duration-300 flex items-center justify-center w-[54px] h-[52px] rounded-xl border-2 shrink-0 shadow-sm",
                    activeProject === "ALL"
                      ? "bg-[#c9a84c] border-[#c9a84c] text-white shadow-md scale-105"
                      : "bg-slate-50 border-slate-200 text-slate-400 group-hover:text-slate-700 group-hover:border-slate-300 opacity-70 group-hover:opacity-100"
                  )}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                    <polyline points="9 22 9 12 15 12 15 22"/>
                  </svg>
                </div>
                <span className={cn(
                  "text-[10px] font-bold tracking-tight leading-tight mt-1 text-center whitespace-nowrap transition-colors",
                  activeProject === "loveit" && selectedBuilding === "A" && selectedFloor === "ALL"
                    ? "text-[#c9a84c] font-black"
                    : "text-slate-400 group-hover:text-slate-700"
                )}>
                  {t("Home")}
                </span>
              </div>

              {/* Project LOVEIT */}
              {showProjectTab("loveit") && (
              <>
              <div
                className="flex flex-col items-center justify-center shrink-0 group cursor-pointer"
                onClick={() => {
                  setActiveProject("loveit");
                  setSelectedBuilding("ALL");
                  setSelectedFloor("ALL");
                  setViewMode("seller");
                }}
                title="LOVE IT WONG AMAT BEACH"
              >
                <div
                  className={cn(
                    "flex items-center justify-center rounded-xl border-2 w-[68px] h-[52px] shrink-0 bg-white p-1 shadow-sm transition-all duration-300",
                    activeProject === "loveit" && !(selectedBuilding === "A" && selectedFloor === "ALL")
                      ? "opacity-100 scale-105 border-slate-900 shadow-md bg-slate-900/5 ring-1 ring-slate-900/15"
                      : "opacity-75 group-hover:opacity-100 border-slate-200 group-hover:border-slate-400"
                  )}
                >
                  <img
                    src="/LOVE.jpg"
                    alt="Love it"
                    className="max-w-full max-h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <span className={cn(
                  "text-[10px] font-bold tracking-tight leading-tight mt-1 text-center whitespace-nowrap transition-colors",
                  activeProject === "loveit" && !(selectedBuilding === "A" && selectedFloor === "ALL")
                    ? "text-slate-950 font-black"
                    : "text-slate-500 group-hover:text-slate-800"
                )}>
                  Love it
                </span>
              </div>
              </>
              )}
              {/* Project LUMINA */}
              {showProjectTab("lumina") && (
              <>
              <div
                className="flex flex-col items-center justify-center shrink-0 group cursor-pointer"
                onClick={() => {
                  setActiveProject("lumina");
                  setSelectedBuilding("LUMINA");
                  setSelectedFloor("ALL");
                  setViewMode("seller");
                }}
                title="Project LUMINA"
              >
                <div
                  className={cn(
                    "flex items-center justify-center rounded-xl border-2 w-[68px] h-[52px] shrink-0 bg-white p-1 shadow-sm transition-all duration-300",
                    activeProject === "lumina"
                      ? "opacity-100 scale-105 border-slate-900 shadow-md bg-slate-900/5 ring-1 ring-slate-900/15"
                      : "opacity-75 group-hover:opacity-100 border-slate-200 group-hover:border-slate-400"
                  )}
                >
                  <img
                    src="/LUMI.png"
                    alt="Lumina"
                    className="max-w-full max-h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <span className={cn(
                  "text-[10px] font-bold tracking-tight leading-tight mt-1 text-center whitespace-nowrap transition-colors",
                  activeProject === "lumina"
                    ? "text-slate-950 font-black"
                    : "text-slate-500 group-hover:text-slate-800"
                )}>
                  Lumina
                </span>
              </div>

              {/* MARINA GOLDEN BAY VICTORIA (แสดงต่อจาก Lumina) */}
              </>
              )}
              {OTHER_PROJECT_TABS.filter((proj) => proj.slot === "afterLumina" && showProjectTab("marina")).map((proj) => (
                <OtherProjectTab
                  key={proj.name}
                  proj={proj}
                  active={activeProject === "other" && selectedFloor === proj.name}
                  onSelect={() => {
                    setActiveProject("other");
                    setSelectedBuilding("ALL");
                    setSelectedFloor(proj.name);
                    setViewMode("seller");
                  }}
                />
              ))}

              {/* Project OLYMPUS */}
              {showProjectTab("olympus") && (
              <>
              <div
                className="flex flex-col items-center justify-center shrink-0 group cursor-pointer"
                onClick={() => {
                  setActiveProject("olympus");
                  setSelectedBuilding("ALL");
                  setSelectedFloor("ALL");
                  setViewMode("seller");
                }}
                title="OLYMPUS CITY GARDEN"
              >
                <div
                  className={cn(
                    "flex items-center justify-center rounded-xl border-2 w-[68px] h-[52px] shrink-0 bg-white p-0.5 shadow-sm transition-all duration-300",
                    activeProject === "olympus"
                      ? "opacity-100 scale-105 border-slate-900 shadow-md bg-slate-900/5 ring-1 ring-slate-900/15"
                      : "opacity-75 group-hover:opacity-100 border-slate-200 group-hover:border-slate-400"
                  )}
                >
                  <img
                    src="/OPL.jpg"
                    alt="Olympus"
                    className="max-w-full max-h-full object-cover rounded-lg"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <span className={cn(
                  "text-[10px] font-bold tracking-tight leading-tight mt-1 text-center whitespace-nowrap transition-colors",
                  activeProject === "olympus"
                    ? "text-slate-950 font-black"
                    : "text-slate-500 group-hover:text-slate-800"
                )}>
                  Olympus
                </span>
              </div>
              </>
              )}
              {/* Project HARMONIA */}
              {showProjectTab("harmonia") && (
              <>
              <div
                className="flex flex-col items-center justify-center shrink-0 group cursor-pointer"
                onClick={() => {
                  setActiveProject("harmonia");
                  setSelectedBuilding("ALL");
                  setSelectedFloor("ALL");
                  setViewMode("seller");
                }}
                title="HARMONIA CITY GARDEN"
              >
                <div
                  className={cn(
                    "flex items-center justify-center rounded-xl border-2 w-[68px] h-[52px] shrink-0 bg-white p-0.5 shadow-sm transition-all duration-300",
                    activeProject === "harmonia"
                      ? "opacity-100 scale-105 border-slate-900 shadow-md bg-slate-900/5 ring-1 ring-slate-900/15"
                      : "opacity-75 group-hover:opacity-100 border-slate-200 group-hover:border-slate-400"
                  )}
                >
                  <img
                    src="/HAR.jpg"
                    alt="Harmonia"
                    className="max-w-full max-h-full object-contain rounded-lg"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = 'https://placehold.co/68x52/FFF/2b5c3f?text=HAR';
                    }}
                  />
                </div>
                <span className={cn(
                  "text-[10px] font-bold tracking-tight leading-tight mt-1 text-center whitespace-nowrap transition-colors",
                  activeProject === "harmonia"
                    ? "text-slate-950 font-black"
                    : "text-slate-500 group-hover:text-slate-800"
                )}>
                  Harmonia
                </span>
              </div>
              </>
              )}
              {/* Project TOWER (City Garden Tower) */}
              {showProjectTab("cgt") && (
              <>
              <div
                className="flex flex-col items-center justify-center shrink-0 group cursor-pointer"
                onClick={() => {
                  setActiveProject("cgt");
                  setSelectedBuilding("ALL");
                  setSelectedFloor("ALL");
                  setViewMode("seller");
                }}
                title="CITY GARDEN TOWER"
              >
                <div
                  className={cn(
                    "flex items-center justify-center rounded-xl border-2 w-[68px] h-[52px] shrink-0 bg-white p-0.5 shadow-sm transition-all duration-300",
                    activeProject === "cgt"
                      ? "opacity-100 scale-105 border-slate-900 shadow-md bg-slate-900/5 ring-1 ring-slate-900/15"
                      : "opacity-75 group-hover:opacity-100 border-slate-200 group-hover:border-slate-400"
                  )}
                >
                  <img
                    src="/Tower.png"
                    alt="City Garden Tower"
                    className="max-w-full max-h-full object-contain rounded-lg"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <span className={cn(
                  "text-[10px] font-bold tracking-tight leading-tight mt-1 text-center whitespace-nowrap transition-colors",
                  activeProject === "cgt"
                    ? "text-slate-950 font-black"
                    : "text-slate-500 group-hover:text-slate-800"
                )}>
                  Tower
                </span>
              </div>

              {/* Other Projects: PATTAYA, PRATUMNAK, PARADISE, THE CLOUD, TROPICANA + โครงการที่สร้างใน Project Management */}
              </>
              )}
              {[...OTHER_PROJECT_TABS.filter((proj) => proj.slot === "end"), ...dynamicProjectTabs].filter(() => showProjectTab("other")).map((proj) => (
                <OtherProjectTab
                  key={proj.name}
                  proj={proj}
                  active={activeProject === "other" && selectedFloor === proj.name}
                  onSelect={() => {
                    setActiveProject("other");
                    setSelectedBuilding("ALL");
                    setSelectedFloor(proj.name);
                    setViewMode("seller");
                  }}
                />
              ))}
            </div>

            {/* Room Status Summary - Re-positioned to top-right in nav */}
            <div className="ml-auto pr-2 pb-1 self-center shrink-0 hidden sm:block">
              <motion.div
                layout
                className={cn(
                  "bg-white border text-center shadow-sm backdrop-blur-md p-2.5 px-4 sm:px-5 transition-all duration-500",
                  activeProject === "lumina"
                    ? "rounded-none border-slate-300"
                    : "rounded-2xl border-slate-200",
                )}
              >
                <div className="flex flex-col gap-0.5 mb-1.5 min-w-[110px] sm:min-w-[120px]">
                  <span className="text-[7px] font-black uppercase tracking-[0.2em] text-[#c9a84c]">
                    {activeProject === "lumina"
                      ? "LUMINA PROJECT"
                      : activeProject === "other" && selectedFloor === MARINA_PROJECT_NAME
                        ? `${MARINA_PROJECT_NAME} • ${selectedFloorRange === "ALL" ? "ALL FLOORS" : `FLOOR ${selectedFloorRange}`}`
                        : `BUILDING ${selectedBuilding} • ${selectedFloor === "ALL" ? "ALL FLOORS" : `FLOOR ${selectedFloor}`}`}
                  </span>
                  <div className="h-px w-full bg-slate-100" />
                </div>
                <div className="flex items-center justify-center gap-4 sm:gap-5">
                  <div className="flex flex-col items-center">
                    <span className="text-lg sm:text-xl font-black text-emerald-600 leading-none tracking-tighter">
                      {
                        filteredRooms.filter((r) => r.Status === "Available")
                          .length
                      }
                    </span>
                    <span className="text-[6px] font-black text-slate-400 uppercase tracking-widest mt-0.5">
                      {t("Available")}
                    </span>
                  </div>
                  <div className="w-[1px] h-6 bg-slate-200 rounded-full" />
                  <div className="flex flex-col items-center">
                    <span className="text-lg sm:text-xl font-black text-slate-900 leading-none tracking-tighter">
                      {activeProject === "lumina" ? 253 : filteredRooms.length}
                    </span>
                    <span className="text-[6px] font-black text-slate-400 uppercase tracking-widest mt-0.5">
                      {t("Total Units")}
                    </span>
                  </div>
                </div>
              </motion.div>
            </div>
          </nav>

          {/* FLOATING LEGEND (Removed floor info as it is now in nav) */}
          <div className="absolute top-20 right-5 z-[50] flex flex-col gap-3"></div>
        </>
      )}

      <AnimatePresence mode="wait">
        {viewMode === "map-editor" ? (
          <motion.div
            key="map-editor"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: "easeInOut" }}
            className="flex-1 flex overflow-hidden"
          >
            <MapEditor
              rooms={visibleRooms}
              selectedBuilding={selectedBuilding}
              selectedFloor={selectedFloor}
              activeProject={activeProject as any}
              onBack={() => setViewMode("manager")}
              onFloorChange={setSelectedFloor}
            />
          </motion.div>
        ) : (
          <motion.div
            key="main-views"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: "easeInOut" }}
            className="flex-1 flex overflow-hidden"
          >
            <AnimatePresence mode="wait">
            {viewMode === "manager" ? (
              <motion.div
                key="manager"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full overflow-y-auto w-full p-0"
              >
                <ManagerView rooms={visibleRooms} quotaRooms={visibleRooms.filter(isQuotaRoom)} onBack={() => setViewMode("seller")} onRoomClick={openRoom} canExport={hasPermission("report.export")} />
              </motion.div>
            ) : viewMode === "room-manager" ? (
              <motion.div
                key="room-manager"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden"
              >
                <RoomManager
                  currentUser={saleUser ? { id: saleUser.id, name: saleUser.name, isAdmin: !!saleUser.isAdmin } : null}
                  can={{
                    edit: canWriteFlag("room.edit"),
                    price: canWriteFlag("room.price_edit"),
                    status: canWriteFlag("room.status_edit"),
                    remove: canWriteFlag("room.delete"),
                    importExport: canWriteFlag("room.import_export"),
                  }}
                  onRoomsChanged={() => { loadData(); }}
                />
              </motion.div>
            ) : viewMode === "project-manager" ? (
              <motion.div
                key="project-manager"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden"
              >
                <ProjectManagement
                  canManage={canWriteFlag("project.manage")}
                  onOpenMatrix={openProjectMatrix}
                  onOpenFloorPlan={openProjectPlan}
                  onRoomsChanged={() => { loadData(); }}
                />
              </motion.div>
            ) : viewMode === "integrations" ? (
              <motion.div
                key="integrations"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden"
              >
                <IntegrationKeys />
              </motion.div>
            ) : viewMode === "audit-log" ? (
              <motion.div
                key="audit-log"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden"
              >
                {hasPermission("admin.audit") ? <AuditLogViewer /> : null}
              </motion.div>
            ) : viewMode === "project-plan" ? (
              <motion.div
                key="project-plan"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden"
              >
                <ProjectPlanView
                  projectName={planProjectName}
                  rooms={visibleRooms}
                  isLoggedIn={!!saleUser}
                  selectedRooms={selectedRooms}
                  onBack={() => openProjectMatrix({ name: planProjectName })}
                  onRoomDetail={openRoom}
                  onBook={saleUser ? (room) => toggleRoomSelection(room) : undefined}
                />
              </motion.div>
            ) : viewMode === "user-manager" ? (
              <motion.div
                key="user-manager"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden"
              >
                {/* หน้าเดียวรวมบัญชีผู้ใช้กับสิทธิ์ — แท็บ Account โผล่เฉพาะคนที่มีสิทธิ์ admin.users */}
                <UserPermissionManager canManageUsers={hasPermission("admin.users")} canSuspend={!!saleUser?.isAdmin} />
              </motion.div>
            ) : viewMode === "agency-permissions" ? (
              <motion.div
                key="agency-permissions"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden"
              >
                <AgencyPermissionManager currentUserName={saleUser?.name || saleUser?.id} />
              </motion.div>
            ) : viewMode === "quotation-approvals" ? (
              <motion.div
                key="quotation-approvals"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden"
              >
                <QuotationApprovals saleUser={saleUser!} rooms={visibleRooms} />
              </motion.div>
            ) : viewMode === "mango-data" ? (
              <motion.div
                key="mango-data"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden"
              >
                <MangoDataView />
              </motion.div>
            ) : viewMode === "report-matrix" ? (
              <motion.div
                key="report-matrix"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full bg-slate-50 overflow-hidden print:h-auto print:overflow-visible print:bg-white"
              >
                <MatrixReport 
                  rooms={visibleRooms}
                  isAdmin={!!saleUser?.isAdmin}
                  canPrint={hasPermission("inventory.print")}
                  canDownload={hasPermission("inventory.download")}
                  onRoomSelect={openRoom}
                />
              </motion.div>

            ) : viewMode === "matrix" ? (
              <motion.div
                key="matrix"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="h-full w-full overflow-y-auto p-4 scrollbar-thin"
              >
                <MatrixView
                  rooms={filteredRooms}
                  isOtherProject={activeProject === "other"}
                  isLoveitProject={activeProject === "loveit" && !searchSpansProjects}
                  showProjectName={activeProject === "ALL" || searchSpansProjects}
                  selectedRooms={selectedRooms}
                  onBuildingLocked={(b) => setLockedBuildingAlert(b)}
                  onRoomClick={(room) => {
                    const b = String(room.Building).toUpperCase().trim();
                    const isLocked = false;
                    if (
                      (room.Status === "Available" ||
                        room.Status === "Waiting Payment") &&
                      saleUser
                    ) {
                      if (isLocked) {
                        setLockedBuildingAlert(b.replace("BUILDING ", ""));
                      } else {
                        toggleRoomSelection(room);
                      }
                    } else {
                      openRoom(room);
                    }
                  }}
                />
              </motion.div>
            ) : (
              <motion.div
                key="seller"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: "easeInOut" }}
                className="flex h-full w-full"
              >
                {/* Marina: แถบซ้ายแสดงห้องตามช่วงชั้น 1-10, 11-20, ... */}
                {activeProject === "other" && selectedFloor === MARINA_PROJECT_NAME && (
                  <div className="w-[76px] border-r flex flex-col items-center py-2 gap-1 overflow-y-auto shrink-0 transition-colors duration-500 bg-white border-slate-200">
                    <button
                      onClick={() => setSelectedFloorRange("ALL")}
                      className={cn(
                        "w-[62px] py-1.5 rounded-lg border font-display font-bold text-[10px] transition-all mb-1 shrink-0",
                        selectedFloorRange === "ALL"
                          ? "bg-[#c9a84c]/15 border-[#c9a84c] text-[#c9a84c]"
                          : "bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-900",
                      )}
                    >
                      {t("ALL")}
                    </button>
                    <div className="w-8 border-t border-slate-200 my-1 shrink-0" />
                    {MARINA_FLOOR_RANGES.map((range) => {
                      const count = visibleRooms.filter((r) => {
                        if (getProjectType(r) !== "other") return false;
                        const p = String((r as any).Project || "").toUpperCase().trim();
                        const b = String(r.Building || "").toUpperCase().trim();
                        return (p || b) === MARINA_PROJECT_NAME && isInFloorRange(r, range.label);
                      }).length;
                      return (
                        <button
                          key={`floor-range-${range.label}`}
                          onClick={() => setSelectedFloorRange(range.label)}
                          className={cn(
                            "w-[62px] h-11 rounded-lg border font-display transition-all flex flex-col items-center justify-center shrink-0",
                            selectedFloorRange === range.label
                              ? "bg-[#c9a84c]/15 border-[#c9a84c] text-[#c9a84c]"
                              : "bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-900",
                          )}
                          title={`Floor ${range.label}`}
                        >
                          <span className="font-bold leading-none text-center text-xs">{range.label}</span>
                          <span className="text-[9px] font-medium opacity-60 mt-0.5">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {(activeProject === "harmonia" || activeProject === "olympus") && (
                  <div className="w-[62px] border-r flex flex-col items-center py-2 gap-1 overflow-y-auto shrink-0 transition-colors duration-500 bg-white border-slate-200">
                    <button
                      onClick={() => setSelectedFloor("ALL")}
                      className={cn(
                        "w-11 py-1.5 rounded-lg border font-display font-bold text-[10px] transition-all mb-1 shrink-0",
                        selectedFloor === "ALL"
                          ? "bg-[#c9a84c]/15 border-[#c9a84c] text-[#c9a84c]"
                          : "bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-900",
                      )}
                    >
                      {t("ALL")}
                    </button>
                    <div className="w-8 border-t border-slate-200 my-1 shrink-0" />
                    {(activeProject === "olympus" ? OLYMPUS_FLOORS : HARMONIA_FLOORS).map((f) => {
                      const tally = tallyFloor(visibleRooms.filter((r) => getProjectType(r) === activeProject && (activeProject === "olympus" ? olympusFloor(r) : harmoniaFloor(r)) === f));
                      return (
                        <button
                          key={`${activeProject}-floor-${f}`}
                          onClick={() => setSelectedFloor(String(f))}
                          className={cn(
                            "w-11 h-11 rounded-lg border font-display transition-all flex flex-col items-center justify-center shrink-0",
                            selectedFloor === String(f)
                              ? "bg-[#c9a84c]/15 border-[#c9a84c] text-[#c9a84c]"
                              : "bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-900",
                          )}
                          title={`Floor ${f}`}
                        >
                          <span className="font-bold leading-none text-center text-sm">{f}</span>
                          <span className="text-[9px] font-medium opacity-60 mt-0.5 tabular-nums">{formatTally(tally)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/*
                  หน้า All Buildings แสดงเป็นตารางรวมทุกตึกทุกชั้นอยู่แล้ว แถบเลือกชั้นจึงไม่มีอะไรให้กรอง
                  และตัวนับก็ขึ้น 0 ทุกชั้น เพราะเงื่อนไขเทียบ Building กับคำว่า "ALL" ซึ่งไม่ตรงกับห้องไหนเลย
                  (แท็บ "other" ใช้คอลัมน์นี้ลิสต์ชื่อโครงการ ไม่ใช่ชั้น จึงต้องคงไว้)
                */}
                {activeProject !== "lumina" && activeProject !== "olympus" && activeProject !== "harmonia" && activeProject !== "cgt" && !(activeProject === "other" && selectedFloor === MARINA_PROJECT_NAME) && !(activeProject !== "other" && String(selectedBuilding).toUpperCase() === "ALL") && (
                  <div
                    className={cn(
                      activeProject === "other" ? "w-[124px]" : "w-[62px]",
                      "border-r flex flex-col items-center py-2 gap-1 overflow-y-auto shrink-0 transition-colors duration-500 bg-white border-slate-200",
                    )}
                  >
                    <button
                      onClick={() => setSelectedFloor("ALL")}
                      className={cn(
                        activeProject === "other" ? "w-[110px]" : "w-11",
                        "py-1.5 rounded-lg border font-display font-bold text-[10px] transition-all mb-1 shrink-0",
                        selectedFloor === "ALL"
                          ? "bg-[#c9a84c]/15 border-[#c9a84c] text-[#c9a84c]"
                          : "bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-900",
                      )}
                    >
                      {t("ALL")}
                    </button>
                    <div className="w-8 border-t border-slate-200 my-1 shrink-0" />
                    {dynamicFloors.map((f, idx) => (
                      <button
                        key={`floor-tab-${idx}-${f}`}
                        onClick={() => setSelectedFloor(f)}
                        className={cn(
                          activeProject === "other" ? "w-[110px] px-2 py-2 h-auto" : "w-11 h-11",
                          "rounded-lg border font-display transition-all flex flex-col items-center justify-center shrink-0",
                          selectedFloor === f
                            ? "bg-[#c9a84c]/15 border-[#c9a84c] text-[#c9a84c]"
                            : "bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-900",
                        )}
                        title={activeProject === "other" ? f : `Floor ${f}`}
                      >
                        <span className={cn(
                          "font-bold leading-none text-center break-words w-full",
                          activeProject === "other" ? "text-[11px]" : "text-sm",
                        )}>
                          {f}
                        </span>
                        {/* ว่าง/ทั้งหมด — เลขรวมอย่างเดียวเท่ากันทุกชั้น (ตึก A มี 24 ห้องทุกชั้น) จึงไม่ได้บอกอะไร */}
                        <span className="text-[9px] font-medium opacity-60 mt-0.5 tabular-nums">
                          {formatTally(
                            tallyFloor(
                              visibleRooms.filter((r) => {
                                if (getProjectType(r) !== activeProject) return false;
                                if (activeProject === "other") {
                                  const p = String((r as any).Project || "").toUpperCase().trim();
                                  const b = String(r.Building || "").toUpperCase().trim();
                                  return (p || b) === f;
                                }
                                return String(r.Building).toUpperCase() ===
                                  String(selectedBuilding).toUpperCase() &&
                                String(r.Floor) === f;
                              }),
                            ),
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div
                  className={cn(
                    "flex-1 overflow-hidden relative transition-colors duration-500 bg-slate-50 text-slate-900",
                  )}
                >
                  {/* Absolute positioning container for seller view content */}
                  <div className="absolute top-8 right-8 z-50 flex flex-col items-end gap-4 scale-100 origin-top-right">
                    <div className="flex flex-col items-end gap-2"></div>
                  </div>

                  {isMarinaTab && selectedFloorRange !== "ALL" && selectedMarinaFloor !== null ? (
                    <div className="h-full w-full overflow-y-auto p-2 sm:p-4">
                      <div className="flex flex-col min-h-full">
                        {/* Marina: แถบเลือกชั้นในช่วงที่เลือก */}
                        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-3 sm:p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
                              <Building2 size={13} className="text-[#c9a84c]" />
                              Floor:
                            </span>
                            {marinaFloorsInRange.map(({ floor, count }) => {
                              const isActive = selectedMarinaFloor === floor;
                              return (
                                <button
                                  key={`marina-floor-${floor}`}
                                  onClick={() => setSelectedMarinaFloor(floor)}
                                  title={`Floor ${floor} (${count} units)`}
                                  className={cn(
                                    "px-3 py-1 rounded-xl font-display text-xs font-bold transition-all border cursor-pointer",
                                    isActive
                                      ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                                      : "bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200"
                                  )}
                                >
                                  {floor}F <span className={cn("text-[10px] font-medium", isActive ? "text-white/70" : "text-slate-400")}>({count})</span>
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex items-center gap-3 flex-wrap">
                            {!saleUser?.isAgency && <QuotaBox tcTqPercentage={tcTqPercentage} tcTqLimit={tcTqLimit} isTcTqFull={isTcTqFull} fqPercentage={fqPercentage} fqLimit={fqLimit} isFQQuotaFull={isFQQuotaFull} />}
                            <div className="text-xs font-bold text-slate-500">
                              {t("Floor")} <span className="text-slate-900 font-black">{selectedMarinaFloor}</span> {t("Plan View")}
                            </div>
                          </div>
                        </div>

                        <div className="relative flex-1 min-h-0 lg:min-h-[70vh] flex items-start lg:items-center justify-center">
                          <FloorPlan
                            rooms={marinaFloorRooms}
                            buildingMap={marinaFloorMap}
                            onRoomClick={(room) => {
                              if ((room.Status === "Available" || room.Status === "Waiting Payment") && saleUser) {
                                toggleRoomSelection(room);
                              } else {
                                openRoom(room);
                              }
                            }}
                            selectedRooms={selectedRooms}
                            projectName={`${MARINA_PROJECT_NAME} - Floor ${selectedMarinaFloor}`}
                            backgroundUrl={(() => {
                              const url = getMarinaPlanUrl(
                                selectedMarinaFloor,
                                marinaFloorRooms.map((r) => String(r.Room || "").replace(/[^0-9]/g, "").slice(-2).padStart(2, "0")),
                              );
                              return url ? `${url}?v=${APP_CACHE_BUSTER}` : undefined;
                            })()}
                            fallbackUrl="/MGB.png"
                          />
                        </div>
                      </div>
                    </div>
                  ) : activeProject === "loveit" && selectedFloor !== "ALL" ? (
                    <div className="h-full w-full overflow-y-auto p-2 sm:p-4">
                      <div className="flex flex-col min-h-full">
                        {/* Floor Plan Building Selector Bar */}
                        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-3 sm:p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
                              <Building2 size={13} className="text-[#c9a84c]" />
                              {t("Building:")}
                            </span>
                            {dynamicBuildings.map((b) => {
                              const isActive = selectedBuilding.toUpperCase() === b.toUpperCase();
                              return (
                                <button
                                  key={`fp-building-${b}`}
                                  onClick={() => setSelectedBuilding(b)}
                                  className={cn(
                                    "px-3 py-1 rounded-xl font-display text-xs font-bold transition-all border cursor-pointer",
                                    isActive
                                      ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                                      : "bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200"
                                  )}
                                >
                                  Building {b}
                                </button>
                              );
                            })}
                          </div>
                          <div className="text-xs font-bold text-slate-500">
                            {t("Floor")} <span className="text-slate-900 font-black">{selectedFloor}</span> {t("Plan View")}
                          </div>
                        </div>

                        <div className="relative flex-1 min-h-0 lg:min-h-[80vh] flex items-start lg:items-center justify-center">
                          <FloorPlan
                            rooms={filteredRooms}
                            buildingMap={buildingMap}
                            onRoomClick={(room) => {
                              const isLockedBuilding = false;
                              if (
                                (room.Status === "Available" ||
                                  room.Status === "Waiting Payment") &&
                                saleUser
                              ) {
                                if (isLockedBuilding) {
                                  setShowComingSoon(true);
                                } else {
                                  toggleRoomSelection(room);
                                }
                              } else {
                                openRoom(room);
                              }
                            }}
                            selectedRooms={selectedRooms}
                            projectName={`Building ${selectedBuilding} - Floor ${selectedFloor}`}
                            showPrice={false}
                            /* เปลี่ยน key เมื่อโหลดแปลนที่อัปโหลดเองเสร็จ เพื่อให้ <img> อ่าน src ใหม่แน่ๆ */
                            key={`plan-${uploadedPlanRevision}`}
                            backgroundUrl={(() => {
                              // Normalize building ID
                              const b = loveitBuilding(selectedBuilding) ?? selectedBuilding.toUpperCase();
                              const floorNum = parseInt(selectedFloor);

                              const plan = loveitFloorPlan(b, floorNum);
                              if (plan) return plan;

                              if (selectedFloor === "ALL") {
                                return "/Love it building.png";
                              }

                              // For individual floors fallback
                              const prefix =
                                b === "A"
                                  ? "AF"
                                  : b === "B"
                                    ? "BF"
                                    : b === "C"
                                      ? "CF"
                                      : "DF";
                              return `/BUL-${b}/${prefix}${selectedFloor}.jpg`;
                            })()}
                            underlayUrl={(() => {
                              const b = loveitBuilding(selectedBuilding) ?? selectedBuilding.toUpperCase();
                              const f = parseInt(selectedFloor);

                              // ตึก B ชั้น 1 ไม่มีแบบห้องแยก จึงไม่แสดงอะไร (พฤติกรรมเดิม)
                              if (b === "B" && f === 1) return undefined;
                              return loveitRoomLayoutPlan(b, f);
                            })()}
                            fallbackUrl="/favicon.jpg"
                          />
                        </div>

                        <div className="p-12 border-t border-slate-200 bg-white flex flex-col items-center gap-6">
                          <h3 className="text-xl font-black uppercase tracking-widest text-slate-400">
                            {t("Layout Reference")}
                          </h3>
                          {/* จอใหญ่ (ทีวีในสำนักงานขาย) กว้างกว่า 1024px มาก ถ้าตรึงไว้เท่าเดิมรูปจะเล็กจนอ่านเลขห้องไม่ออก */}
                          <div className="w-full max-w-5xl xl:max-w-7xl 2xl:max-w-[1600px] rounded-3xl overflow-hidden shadow-[0_30px_60px_-12px_rgba(0,0,0,0.15)] border border-slate-100">
                            <img
                              src={(() => {
                                const b = loveitBuilding(selectedBuilding) ?? selectedBuilding.toUpperCase();
                                const f = parseInt(selectedFloor);
                                return loveitRoomLayoutPlan(b, f) ?? "/favicon.jpg";
                              })()}
                              alt="Building Secondary Layout"
                              onClick={(e) => setLayoutZoomSrc(e.currentTarget.src)}
                              className="w-full h-auto block cursor-zoom-in"
                              onError={(e) => {
                                const b = loveitBuilding(selectedBuilding) ?? selectedBuilding.toUpperCase();
                                if (b === "A")
                                  e.currentTarget.src = "/LOVEIT/A-ROOMS.jpg";
                                else
                                  e.currentTarget.src = "/favicon.jpg";
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : activeProject === "olympus" && selectedFloor !== "ALL" ? (
                    (() => {
                      const floorRooms = visibleRooms.filter((r) => getProjectType(r) === "olympus" && olympusFloor(r) === parseInt(String(selectedFloor), 10));
                      const buildingsOnFloor = [...new Set(floorRooms.map((r) => olympusBuildingOf(r)).filter(Boolean))].sort();
                      const currentBuilding = selectedBuilding !== "ALL" && olympusBuildingOf({ Building: selectedBuilding }) ? olympusBuildingOf({ Building: selectedBuilding }) : buildingsOnFloor[0] || "APOLLO";
                      const planRooms = floorRooms.filter((r) => olympusBuildingOf(r) === currentBuilding);
                      return (
                        <div className="h-full w-full overflow-y-auto p-2 sm:p-4">
                          <div className="flex flex-col min-h-full">
                            {/* Olympus: แปลนแยกรายอาคาร (ภาพเดียวทุกชั้น) + ตัวเลือกอาคาร */}
                            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-3 sm:p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
                                  <Building2 size={13} className="text-[#c9a84c]" />
                                  {t("Building:")}
                                </span>
                                {(buildingsOnFloor.length ? buildingsOnFloor : ["APOLLO", "BARCELON", "CORSICA", "DELOS", "EDEN", "FLORENCE"]).map((b) => {
                                  const isActive = currentBuilding === b;
                                  const count = floorRooms.filter((r) => olympusBuildingOf(r) === b).length;
                                  return (
                                    <button
                                      key={`olympus-building-${b}`}
                                      onClick={() => setSelectedBuilding(b)}
                                      className={cn(
                                        "px-3 py-1 rounded-xl font-display text-xs font-bold transition-all border cursor-pointer",
                                        isActive
                                          ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                                          : "bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200"
                                      )}
                                    >
                                      {b} <span className={cn("text-[10px] font-medium", isActive ? "text-white/70" : "text-slate-400")}>({count})</span>
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="text-xs font-bold text-slate-500">
                                {t("Floor")} <span className="text-slate-900 font-black">{selectedFloor}</span> {t("Plan View")}
                              </div>
                            </div>

                            <div className="relative flex-1 min-h-0 lg:min-h-[70vh] flex items-start lg:items-center justify-center">
                              <FloorPlan
                                rooms={planRooms}
                                buildingMap={getOlympusFloorMap(currentBuilding, planRooms)}
                                onRoomClick={(room) => {
                                  if ((room.Status === "Available" || room.Status === "Waiting Payment") && saleUser) {
                                    toggleRoomSelection(room);
                                  } else {
                                    openRoom(room);
                                  }
                                }}
                                selectedRooms={selectedRooms}
                                projectName={`${OLYMPUS_PROJECT_NAME} - ${currentBuilding} - Floor ${selectedFloor}`}
                                backgroundUrl={(() => {
                                  const url = getOlympusPlanUrl(currentBuilding);
                                  return url ? `${url}?v=${APP_CACHE_BUSTER}` : undefined;
                                })()}
                                fallbackUrl="/OPL.jpg"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  ) : activeProject === "harmonia" && selectedFloor !== "ALL" ? (
                    <div className="h-full w-full overflow-y-auto p-2 sm:p-4">
                      <div className="flex flex-col min-h-full">
                        {/* Harmonia: แปลนชั้นรวม 4 อาคาร + ตัวเลือกอาคาร */}
                        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-3 sm:p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
                              <Building2 size={13} className="text-[#c9a84c]" />
                              {t("Building:")}
                            </span>
                            {["ALL", ...dynamicBuildings].map((b) => {
                              const isActive = selectedBuilding.toUpperCase() === b.toUpperCase();
                              return (
                                <button
                                  key={`harmonia-building-${b}`}
                                  onClick={() => setSelectedBuilding(b)}
                                  className={cn(
                                    "px-3 py-1 rounded-xl font-display text-xs font-bold transition-all border cursor-pointer",
                                    isActive
                                      ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                                      : "bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200"
                                  )}
                                >
                                  {b === "ALL" ? t("ALL") : b.startsWith("BUILDING ") ? b : `${b}`}
                                </button>
                              );
                            })}
                          </div>
                          <div className="text-xs font-bold text-slate-500">
                            {t("Floor")} <span className="text-slate-900 font-black">{selectedFloor}</span> {t("Plan View")}
                            <span className="ml-2 text-slate-400 font-medium">({filteredRooms.length})</span>
                          </div>
                        </div>

                        <div className="relative flex-1 min-h-0 lg:min-h-[70vh] flex items-start lg:items-center justify-center">
                          <FloorPlan
                            rooms={filteredRooms}
                            buildingMap={getHarmoniaFloorMap(parseInt(String(selectedFloor), 10), filteredRooms)}
                            onRoomClick={(room) => {
                              if ((room.Status === "Available" || room.Status === "Waiting Payment") && saleUser) {
                                toggleRoomSelection(room);
                              } else {
                                openRoom(room);
                              }
                            }}
                            selectedRooms={selectedRooms}
                            projectName={`${HARMONIA_PROJECT_NAME} - Floor ${selectedFloor}`}
                            backgroundUrl={(() => {
                              const url = getHarmoniaPlanUrl(parseInt(String(selectedFloor), 10));
                              return url ? `${url}?v=${APP_CACHE_BUSTER}` : undefined;
                            })()}
                            fallbackUrl="/HAR.jpg"
                          />
                        </div>
                      </div>
                    </div>
                  ) : activeProject === "ALL" || (activeProject === "loveit" && selectedFloor === "ALL") || activeProject === "other" || activeProject === "olympus" || activeProject === "harmonia" || activeProject === "cgt" ? (
                    <div className="h-full overflow-y-auto p-2 md:p-4">
                      <div className="w-full mx-auto">
                        {/* Home: ราคาเริ่มต้นของแต่ละโครงการ (กดเพื่อเข้าโครงการนั้น) */}
                        {activeProject === "ALL" && hasPermission("price.view") && (
                          <StartingPrices
                            items={visibleStartingPrices((tab) => showProjectTab(tab))}
                            onSelect={goToProject}
                          />
                        )}
                        {/* BUILDING & MATRIX CONTROLS TOOLBAR */}
                        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-3 sm:p-5 mb-4 sm:mb-5 transition-all">
                          {/* TOP ROW: Title, Quota & Print Actions */}
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                            {/* Left: Project title & Building status */}
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-[#c9a84c] shrink-0 shadow-sm">
                                <Building2 size={22} />
                              </div>
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h2 className="text-base sm:text-xl font-display font-black uppercase tracking-tight text-slate-900 break-words">
                                    {activeProject === "other" && selectedFloor !== "ALL"
                                      ? selectedFloor
                                      : selectedBuilding === "ALL"
                                      ? `${activeProject === "ALL" ? "ALL PROJECTS" : activeProject === "olympus" ? "OLYMPUS CITY GARDEN" : activeProject === "harmonia" ? "HARMONIA CITY GARDEN" : activeProject === "loveit" ? "LOVE IT WONG AMAT" : activeProject === "cgt" ? "CITY GARDEN TOWER" : activeProject.toUpperCase()} • ALL BUILDINGS MATRIX`
                                      : `${activeProject === "ALL" ? "ALL PROJECTS" : activeProject === "olympus" ? "OLYMPUS CITY GARDEN" : activeProject === "harmonia" ? "HARMONIA CITY GARDEN" : activeProject === "loveit" ? "LOVE IT WONG AMAT" : activeProject === "cgt" ? "CITY GARDEN TOWER" : activeProject.toUpperCase()} • BUILDING ${selectedBuilding}`}
                                  </h2>
                                  {(selectedBuilding === "C" || selectedBuilding === "D") && activeProject === "loveit" && (
                                    <span className="bg-amber-500/15 text-amber-700 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest border border-amber-500/30">
                                      View Only
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-medium text-slate-500 mt-0.5">
                                  {selectedBuilding === "ALL"
                                    ? "Showing all buildings unit inventory matrix"
                                    : `${t("Filtering room units in")} ${t("Building")} ${selectedBuilding}`}
                                </p>
                              </div>
                            </div>

                            {/* Right: Quota & Action bar */}
                            <div className="flex items-center gap-3 sm:gap-4 flex-wrap ml-auto lg:ml-0">
                              {/* QUOTA INFO */}
                              {!saleUser?.isAgency && (activeProject === "ALL" || activeProject === "loveit" || activeProject === "olympus" || activeProject === "harmonia" || activeProject === "cgt" || isMarinaTab) && (
                                <QuotaBox tcTqPercentage={tcTqPercentage} tcTqLimit={tcTqLimit} isTcTqFull={isTcTqFull} fqPercentage={fqPercentage} fqLimit={fqLimit} isFQQuotaFull={isFQQuotaFull} />
                              )}

                              {/* PRINT MATRIX & COUNTERS */}
                              <div className="flex items-center gap-2.5 flex-wrap max-w-full bg-slate-900 text-white px-3.5 py-1.5 rounded-xl border border-slate-800 shadow-sm">
                                <button
                                  onClick={async () => {
                                    const el = document.getElementById('matrix-view-grid-container');
                                    const header = document.getElementById('matrix-print-header');
                                    if (!el) return;
                                    try {
                                      if (header) header.style.display = 'flex';
                                      const { default: jsPDF } = await import('jspdf');
                                      await new Promise(r => setTimeout(r, 50));
                                      const canvas = await toCanvas(el, {
                                        pixelRatio: 2,
                                        backgroundColor: '#ffffff'
                                      });
                                      if (header) header.style.display = 'none';
                                      const imgData = canvas.toDataURL('image/png');
                                      const pdf = new jsPDF('landscape', 'mm', 'a4');
                                      const pdfWidth = pdf.internal.pageSize.getWidth();
                                      const pdfHeight = pdf.internal.pageSize.getHeight();
                                      const imgWidth = canvas.width;
                                      const imgHeight = canvas.height;
                                      const margin = 10;
                                      const ratio = Math.min((pdfWidth - margin*2) / imgWidth, (pdfHeight - margin*2) / imgHeight);
                                      const imgX = (pdfWidth - imgWidth * ratio) / 2;
                                      const imgY = margin;
                                      pdf.addImage(imgData, 'PNG', imgX, imgY, imgWidth * ratio, imgHeight * ratio);
                                      pdf.save(`Building_Matrix_${selectedBuilding}.pdf`);
                                      logDownload('pricelist', { format: 'pdf', label: `Building Matrix ${selectedBuilding}` });
                                    } catch (err) {
                                      console.error(err);
                                      alert('Failed to generate PDF');
                                    } finally {
                                      if (header) header.style.display = 'none';
                                    }
                                  }}
                                  className="flex items-center gap-1.5 text-[#c9a84c] hover:text-white px-2 py-1 rounded-lg font-black text-[11px] uppercase transition-colors"
                                  title="Print Matrix to PDF"
                                >
                                  <Printer size={13} />
                                  <span>{t("Print Matrix")}</span>
                                </button>
                                {reportProject && hasPermission("price.view") && (
                                  <>
                                    <div className="w-px h-4 bg-slate-700" />
                                    <button
                                      onClick={() => setShowPriceByFloor(true)}
                                      className="flex items-center gap-1.5 text-[#c9a84c] hover:text-white px-2 py-1 rounded-lg font-black text-[11px] uppercase transition-colors"
                                      title={t("Price by Floor")}
                                    >
                                      <FileText size={13} />
                                      <span>{t("Price by Floor")}</span>
                                    </button>
                                  </>
                                )}
                                <div className="w-px h-4 bg-slate-700" />
                                <div className="flex items-baseline gap-1.5 px-1">
                                  <span className="text-[10px] font-bold text-slate-400 uppercase">{t("Total:")}</span>
                                  <span className="text-xs sm:text-sm font-black text-white">
                                    {filteredRooms.length}
                                  </span>
                                </div>
                                <div className="w-px h-4 bg-slate-700" />
                                <div className="flex items-baseline gap-1.5 px-1">
                                  <span className="text-[10px] font-bold text-emerald-400 uppercase">{t("Available:")}</span>
                                  <span className="text-xs sm:text-sm font-black text-emerald-400">
                                    {filteredRooms.filter((r) => r.Status === "Available").length}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* BOTTOM ROW: Dynamic Building Selectors */}
                          {(activeProject === "ALL" || activeProject === "loveit" || activeProject === "olympus" || activeProject === "harmonia" || activeProject === "cgt") && (
                            <div className="pt-3.5 flex items-center gap-2 flex-wrap max-[480px]:grid max-[480px]:grid-cols-2">
                              <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1 max-[480px]:col-span-2">
                                <Building2 size={13} className="text-[#c9a84c]" />
                                {t("Building:")}
                              </span>

                              {/* ALL BUILDINGS BUTTON */}
                              <button
                                onClick={() => {
                                  setSelectedBuilding("ALL");
                                  setSelectedFloor("ALL");
                                }}
                                className={cn(
                                  "px-3.5 py-1.5 rounded-xl font-display text-xs font-bold transition-all flex items-center gap-2 border cursor-pointer whitespace-nowrap max-[480px]:justify-between max-[480px]:px-2.5",
                                  selectedBuilding === "ALL"
                                    ? "bg-[#c9a84c] text-slate-900 border-[#c9a84c] shadow-sm font-black"
                                    : "bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200"
                                )}
                              >
                                <span>{t("All Buildings")}</span>
                                <span
                                  className={cn(
                                    "text-[10px] font-black px-1.5 py-0.5 rounded-full",
                                    selectedBuilding === "ALL"
                                      ? "bg-slate-900/20 text-slate-900"
                                      : "bg-slate-200/80 text-slate-600"
                                  )}
                                >
                                  {visibleRooms.filter(r => getProjectType(r) === activeProject).length}
                                </span>
                              </button>

                              {/* INDIVIDUAL BUILDING BUTTONS */}
                              {dynamicBuildings.length > 0 ? (
                                dynamicBuildings.map((b) => {
                                  const isActive = selectedBuilding.toUpperCase() === b.toUpperCase();
                                  const count = visibleRooms.filter(
                                    (r) =>
                                      (activeProject === "ALL" ? getProjectType(r) !== "lumina" : getProjectType(r) === activeProject) &&
                                      String(r.Building).toUpperCase() === b.toUpperCase()
                                  ).length;
                                  const displayName =
                                    activeProject === "olympus" || activeProject === "harmonia" || activeProject === "cgt"
                                      ? (b.startsWith('BUILDING ') ? b.replace('BUILDING ', 'Building ') : b)
                                      : `Building ${b}`;

                                  return (
                                    <button
                                      key={`toolbar-b-${b}`}
                                      onClick={() => {
                                        setSelectedBuilding(b);
                                        setSelectedFloor("ALL");
                                      }}
                                      className={cn(
                                        "px-3.5 py-1.5 rounded-xl font-display text-xs font-bold transition-all flex items-center gap-2 border cursor-pointer whitespace-nowrap max-[480px]:justify-between max-[480px]:px-2.5",
                                        isActive
                                          ? "bg-slate-900 text-white border-slate-900 shadow-md font-black"
                                          : "bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border-slate-200"
                                      )}
                                    >
                                      <span>{displayName}</span>
                                      <span
                                        className={cn(
                                          "text-[10px] font-black px-1.5 py-0.5 rounded-full",
                                          isActive
                                            ? "bg-amber-400 text-slate-950 font-black"
                                            : "bg-slate-200/80 text-slate-600"
                                        )}
                                      >
                                        {count}
                                      </span>
                                    </button>
                                  );
                                })
                              ) : (
                                <span className="text-xs text-slate-400 italic">No building options available</span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="pb-24 overflow-visible">
                          {filteredRooms.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-20 text-[#777]">
                              <Layout size={32} className="mb-4 opacity-20" />
                              {/* ระหว่างค้นหา ตัวกรองตึก/ชั้นไม่ได้ถูกใช้ จึงต้องไม่โทษตึกที่เลือกอยู่ */}
                              {globalSearchTerm.trim() || hasRefineFilters ? (
                                <>
                                  <p className="text-sm font-medium text-center px-4">
                                    {smartQuery.text
                                      ? <>{t("No room matches")} "{smartQuery.text}"{hasRefineFilters ? ` ${lang === "th" ? "กับตัวกรองที่เลือก" : "with the selected filters"}` : ""}</>
                                      : (lang === "th" ? "ไม่มีห้องตรงกับตัวกรองที่เลือก" : "No room matches the selected filters")}
                                  </p>
                                  <button
                                    onClick={hasRefineFilters ? clearAllFilters : () => setGlobalSearchTerm("")}
                                    className="mt-3 text-xs font-bold text-slate-600 underline underline-offset-4 hover:text-slate-900"
                                  >
                                    {hasRefineFilters ? (lang === "th" ? "ล้างตัวกรองทั้งหมด" : "Clear all filters") : t("Clear search")}
                                  </button>
                                </>
                              ) : (
                                <p className="text-sm font-medium">
                                  No room data found {selectedBuilding !== "ALL" ? `for Building ${selectedBuilding}` : ''}
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="origin-top bg-white p-2 sm:p-4 rounded-xl" id="matrix-view-grid-container">
                              <div id="matrix-print-header" style={{ display: 'none' }} className="flex-col items-center justify-center mb-8 w-full text-center">
                                {activeProject === "olympus" ? (
                                  <>
                                    <img src="/OPL.jpg" alt="Logo" className="h-20 mb-4 object-contain mx-auto" />
                                    <h2 className="text-3xl font-black font-display text-black uppercase tracking-tight">OLYMPUS CITY GARDEN</h2>
                                    <h3 className="text-xl font-bold font-display text-gray-800 uppercase tracking-tight mt-2">BUILDING {selectedBuilding === "ALL" ? "ALL" : selectedBuilding}</h3>
                                  </>
                                ) : activeProject === "harmonia" ? (
                                  <>
                                    <img src="/HAR.jpg" alt="Logo" className="h-20 mb-4 object-contain mx-auto" onError={(e) => {
                                      (e.target as HTMLImageElement).src = 'https://placehold.co/100x50/FFF/2b5c3f?text=HAR';
                                    }} />
                                    <h2 className="text-3xl font-black font-display text-black uppercase tracking-tight">HARMONIA CITY GARDEN PATTAYA</h2>
                                    <h3 className="text-xl font-bold font-display text-gray-800 uppercase tracking-tight mt-2">BUILDING {selectedBuilding === "ALL" ? "ALL" : selectedBuilding}</h3>
                                  </>
                                ) : activeProject === "cgt" ? (
                                  <>
                                    <img src="/Tower.png" alt="City Garden Tower" className="h-20 mb-4 object-contain mx-auto" />
                                    <h2 className="text-3xl font-black font-display text-black uppercase tracking-tight">CITY GARDEN TOWER</h2>
                                    <h3 className="text-xl font-bold font-display text-gray-800 uppercase tracking-tight mt-2">BUILDING {selectedBuilding === "ALL" ? "ALL" : selectedBuilding}</h3>
                                  </>
                                ) : activeProject === "other" ? (
                                  <h2 className="text-3xl font-black font-display text-black uppercase tracking-tight">Project Status</h2>
                                ) : activeProject === "ALL" ? (
                                  <h2 className="text-3xl font-black font-display text-black uppercase tracking-tight">ALL PROJECTS INVENTORY</h2>
                                ) : (
                                  <>
                                    <img src="/LOVE.jpg" alt="Logo" className="h-20 mb-4 object-contain mx-auto" />
                                    <h2 className="text-3xl font-black font-display text-black uppercase tracking-tight">PRE - SALE LAUNCHING PRICE</h2>
                                    <h3 className="text-xl font-bold font-display text-gray-800 uppercase tracking-tight mt-2">LOVE IT WONG AMAT BEACH - BUILDING {selectedBuilding === "ALL" ? "ALL" : selectedBuilding}</h3>
                                  </>
                                )}
                              </div>
                              {isMarinaTab && selectedFloorRange === "ALL" ? (
                              /* Marina หน้า ALL: Building Matrix รูปทรงอาคารตามผัง Pricelist & Matrix */
                              <MarinaBuildingMatrix
                                rooms={filteredRooms}
                                selectedRooms={selectedRooms}
                                onRoomClick={(room) => {
                                  if ((room.Status === "Available" || room.Status === "Waiting Payment") && saleUser) {
                                    toggleRoomSelection(room);
                                  } else {
                                    openRoom(room);
                                  }
                                }}
                              />
                              ) : (
                              <MatrixView
                                rooms={filteredRooms}
                                isOtherProject={activeProject === "other"}
                                isLoveitProject={activeProject === "loveit" && !searchSpansProjects}
                                showProjectName={activeProject === "ALL" || searchSpansProjects}
                                hideHeader={true}
                                selectedRooms={selectedRooms}
                                onBuildingLocked={(b) =>
                                  setLockedBuildingAlert(b)
                                }
                                onRoomClick={(room) => {
                                  const isLockedBuilding = false;
                                  if (
                                    (room.Status === "Available" ||
                                      room.Status === "Waiting Payment") &&
                                    saleUser
                                  ) {
                                    if (isLockedBuilding) {
                                      setLockedBuildingAlert(selectedBuilding);
                                    } else {
                                      toggleRoomSelection(room);
                                    }
                                  } else {
                                    openRoom(room);
                                  }
                                }}
                              />
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <FloorPlan
                      rooms={filteredRooms}
                      buildingMap={buildingMap}
                      onRoomClick={(room) => {
                        if (
                          (room.Status === "Available" ||
                            room.Status === "Waiting Payment") &&
                          saleUser
                        ) {
                          toggleRoomSelection(room);
                        } else {
                          openRoom(room);
                        }
                      }}
                      selectedRooms={selectedRooms}
                      projectName="LUMINA PROJECT"
                      backgroundUrl="/LUMINA/Lumina.jpg"
                      fallbackUrl="/favicon.jpg"
                    />
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>



      <AnimatePresence>
        {previewInfo && (
          <motion.div
            key="preview-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/95 backdrop-blur-md"
            onClick={() => {
              if (isPreviewZoomed) setIsPreviewZoomed(false);
              else setPreviewInfo(null);
            }}
          >
            <motion.div
              key="preview-modal-content"
              layout
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className={cn(
                "relative transition-all duration-500 bg-[#13131a] overflow-hidden border border-[#2a2a38] shadow-[0_50px_100px_rgba(0,0,0,1)] flex flex-col",
                isPreviewZoomed
                  ? "w-full h-full rounded-none border-none p-0"
                  : "max-w-5xl w-full rounded-[32px]",
              )}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="absolute top-6 right-6 z-20 flex gap-2">
                <button
                  onClick={() => setIsPreviewZoomed(!isPreviewZoomed)}
                  className="p-3 bg-black/50 hover:bg-white/10 text-white rounded-full transition-all backdrop-blur-md border border-white/10"
                  title={isPreviewZoomed ? "Minimize" : "Maximize"}
                >
                  {isPreviewZoomed ? (
                    <Minimize2 size={24} />
                  ) : (
                    <Maximize size={24} />
                  )}
                </button>
                <button
                  onClick={() => {
                    setPreviewInfo(null);
                    setIsPreviewZoomed(false);
                  }}
                  className="p-3 bg-black/50 hover:bg-[#c9a84c] hover:text-black text-white rounded-full transition-all backdrop-blur-md border border-white/10"
                >
                  <X size={24} />
                </button>
              </div>

              <div
                className={cn(
                  "relative bg-transparent flex items-center justify-center group overflow-hidden cursor-zoom-in",
                  isPreviewZoomed ? "flex-1 w-full" : "aspect-video w-full",
                )}
                onClick={() => setIsPreviewZoomed(!isPreviewZoomed)}
              >
                <img
                  src={previewInfo.image}
                  alt={previewInfo.title}
                  className={cn(
                    "transition-all duration-500",
                    isPreviewZoomed
                      ? "w-full h-full object-contain"
                      : "w-full h-full object-contain",
                  )}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.src = "/favicon.jpg";
                  }}
                />

                {!isPreviewZoomed && (
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                    <div className="bg-white/10 backdrop-blur-md px-6 py-3 rounded-2xl border border-white/20 flex items-center gap-3">
                      <Maximize size={20} className="text-[#c9a84c]" />
                      <span className="text-white font-black uppercase text-xs tracking-widest">
                        Click to enlarge
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {!isPreviewZoomed && (
                <div className="p-8 bg-[#13131a] relative shrink-0">
                  <div className="flex items-end justify-between gap-6">
                    <div>
                      <div className="flex items-center gap-3 mb-2">
                        <span className="px-3 py-1 bg-[#c9a84c] text-black text-[10px] font-black uppercase tracking-widest rounded-full">
                          Building {previewInfo.building || "A"}
                        </span>
                        <span className="text-[10px] font-black text-[#777] uppercase tracking-[0.3em]">
                          Plan Overview
                        </span>
                      </div>
                      <h3 className="text-4xl font-display font-black text-[#f0f0f0] tracking-tight">
                        {previewInfo.title}
                      </h3>
                      <p className="text-[#777] font-medium mt-2 max-w-md">
                        Detailed architectural visualization for selected unit
                        type. This showcase represents the premium finishing and
                        spatial layout. Click on image to expand.
                      </p>
                    </div>
                    <button
                      onClick={() => setPreviewInfo(null)}
                      className="h-16 px-10 bg-[#c9a84c] text-black rounded-2xl font-display font-black text-lg hover:scale-[1.05] active:scale-95 transition-all shadow-[0_20px_40px_rgba(201,168,76,0.3)]"
                    >
                      Close Preview
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showQRModal && (
          <motion.div
            key="qr-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
            onClick={() => setShowQRModal(false)}
          >
            <motion.div
              key="qr-modal-content"
              initial={{ scale: 0.9, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 30 }}
              className="relative max-w-sm w-full bg-white rounded-[2.5rem] overflow-hidden shadow-2xl p-10 text-center"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-col items-center gap-8">
                <div className="p-4 bg-emerald-50 rounded-2xl text-emerald-600 shadow-sm border border-emerald-100">
                  <QrCode size={40} />
                </div>
                <div>
                  <h3 className="text-2xl font-display font-black text-slate-900 uppercase tracking-tight">
                    Payment QR Code
                  </h3>
                  <p className="text-slate-500 text-sm font-medium mt-2 leading-relaxed">
                    Please scan the QR code below to complete your payment.
                  </p>
                </div>

                <div className="w-full aspect-square bg-slate-50 rounded-3xl border border-slate-100 flex items-center justify-center p-6 shadow-inner">
                  <img
                    src="/QR.jpg"
                    alt="Payment QR"
                    className="w-full h-full object-contain drop-shadow-sm"
                    onError={(e) => {
                      e.currentTarget.src = "/favicon.jpg";
                    }}
                  />
                </div>

                <button
                  onClick={() => setShowQRModal(false)}
                  className="w-full py-5 bg-slate-900 text-white rounded-[1.25rem] font-display font-black text-base hover:bg-slate-800 transition-all shadow-xl hover:shadow-2xl active:scale-95"
                >
                  Close Window
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showComingSoon && (
          <motion.div
            key="coming-soon-overlay"
            className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              key="coming-soon-content"
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-[2.5rem] p-10 max-w-sm w-full text-center shadow-2xl relative"
            >
              <button
                onClick={() => setShowComingSoon(false)}
                className="absolute top-6 right-6 p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400"
              >
                <X size={20} />
              </button>

              <div className="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-6 text-rose-500 shadow-inner">
                <motion.div
                  animate={{ scale: [1, 1.2, 1] }}
                  transition={{ repeat: Infinity, duration: 1.5 }}
                >
                  <Heart size={40} fill="currentColor" />
                </motion.div>
              </div>

              <h3 className="text-2xl font-display font-black text-slate-900 leading-tight mb-2 uppercase">
                "LOVE IT" is on its way.
              </h3>
              <p className="text-slate-500 font-bold uppercase tracking-widest text-xs mb-8">
                See you soon! ❤️
              </p>

              <button
                onClick={() => setShowComingSoon(false)}
                className="w-full bg-slate-900 text-white font-display font-black py-4 rounded-2xl hover:bg-slate-800 transition-all uppercase tracking-widest text-xs"
              >
                Accept
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ImageLightbox
        open={!!layoutZoomSrc}
        onClose={() => setLayoutZoomSrc(null)}
        src={layoutZoomSrc ?? undefined}
        title={`${selectedBuilding} · ${selectedFloor}`}
      />

      <RoomDetailsModal
        room={selectedRoom}
        allRooms={rooms}
        onOpenRoom={openRoom}
        shareUrl={selectedRoom ? roomShareUrl(getProjectType(selectedRoom), String(selectedRoom.Room ?? '')) : undefined}
        onClose={closeRoom}
        onUpdateStatus={handleUpdateStatus}
        isLoggedIn={!!saleUser}
        isAdmin={!isAuditMode && !!saleUser?.isAdmin}
        canEditImages={canWrite("room.images")}
        canQuote={canWrite("quotation.create")}
        canDiscount={canWrite("quotation.discount")}
        isAgency={!isAuditMode && !!saleUser?.isAgency && !saleUser?.isAdmin}
        saleUser={saleUser}
        buildingMap={buildingMap}
        isOtherProject={activeProject === "other"}
      />
      <AnimatePresence>
        {showChangePassword && <ChangePasswordModal onClose={() => setShowChangePassword(false)} />}
        {showProfilePicture && saleUser && (
          <ProfilePictureModal
            user={saleUser}
            onClose={() => setShowProfilePicture(false)}
            onChanged={(avatar) => setSaleUser((u) => (u ? { ...u, avatar } : u))}
          />
        )}
        {saleUser && mustChangePassword && (
          <ChangePasswordModal
            forced
            onClose={() => {}}
            onLogout={() => { setToken(null); setSaleUser(null); setMustChangePassword(false); setSelectedRooms([]); resetRoomsCache(); }}
            onChanged={() => {
              setMustChangePassword(false);
              setSaleUser((u) => (u ? { ...u, mustChangePassword: false } : u));
              resetRoomsCache();
              loadData(); // โหลดข้อมูลใหม่ — ก่อนเปลี่ยนรหัสผ่านทุกคำขอถูกปฏิเสธ
            }}
          />
        )}
        {showPriceByFloor && (
          <Suspense fallback={null}>
            <PriceByFloorReport
              project={reportProject}
              rooms={visibleRooms.filter((r) => reportProjectOf(r) === reportProject)}
              userName={saleUser?.name}
              onClose={() => setShowPriceByFloor(false)}
            />
          </Suspense>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showProjectDashboardModal && saleUser && (
          <ProjectDashboardModal
            agencyUser={saleUser}
            userPermissions={userPermissions}
            allRooms={rooms}
            currentProjectId={activeProject}
            onSelectProject={(projectId) => {
              setActiveProject(projectId);
              setShowProjectDashboardModal(false);
              setViewMode("seller");
              Promise.resolve(localStorage.getItem('app_token') || '').then(token => {
                fetch('/api/project/select', {
                  method: 'POST',
                  headers: { 
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                  },
                  body: JSON.stringify({ agency_id: saleUser?.id, project_id: projectId })
                }).catch((err) => console.warn(err));
              });
            }}
            onClose={() => setShowProjectDashboardModal(false)}
            isChangeProjectMode={true}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showGlobalQuotation && (
          <QuotationModal
            key="global-quotation-modal"
            allRooms={rooms}
            defaultSalesPerson={saleUser?.name}
            saleUser={saleUser}
            onClose={() => setShowGlobalQuotation(false)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showQuotationList && (
          <QuotationListModal
            key="quotation-list-modal"
            saleUser={saleUser}
            allRooms={rooms}
            onClose={() => setShowQuotationList(false)}
          />
        )}
      </AnimatePresence>

      {/* Floating Fullscreen Controls */}
      <div className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] sm:bottom-6 sm:right-6 z-[100] flex gap-2 print:hidden">
        <button
          onClick={toggleFullscreen}
          className="p-2.5 sm:p-4 bg-white/90 sm:bg-white border border-slate-200 rounded-2xl sm:rounded-3xl shadow-xl sm:shadow-2xl hover:bg-slate-50 transition-all group active:scale-95"
          title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
        >
          {isFullscreen ? (
            <Minimize2
              size={24}
              className="w-5 h-5 sm:w-6 sm:h-6 text-slate-900 group-hover:scale-110 transition-transform"
            />
          ) : (
            <Maximize
              size={24}
              className="w-5 h-5 sm:w-6 sm:h-6 text-slate-900 group-hover:scale-110 transition-transform"
            />
          )}
        </button>
      </div>

      {/* Booking Error Toast */}
      <AnimatePresence>
        {bookingError && (
          <motion.div
            key="booking-error-toast"
            initial={{ opacity: 0, y: 100, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 100, x: "-50%" }}
            className="fixed bottom-24 left-1/2 z-[200] bg-red-600 text-white px-6 py-4 rounded-3xl shadow-2xl flex items-center gap-4 min-w-[320px]"
          >
            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
              <AlertCircle size={24} />
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] font-black uppercase tracking-[0.2em] opacity-80">
                Booking Denied
              </span>
              <span className="text-xs font-bold leading-tight">
                {bookingError}
              </span>
            </div>
            <button
              onClick={() => setBookingError(null)}
              className="ml-auto p-2 hover:bg-white/10 rounded-full transition-colors"
            >
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirm Countdown Popup */}
      <AnimatePresence>
        {confirmCountdown !== null && (
          <motion.div
            key="confirm-countdown-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[300] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-8"
          >
            <motion.div
              key="confirm-countdown-content"
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white rounded-[2rem] p-10 max-w-sm w-full shadow-2xl flex flex-col items-center text-center"
            >
              <div className="w-20 h-20 bg-[#c9a84c]/20 rounded-full flex items-center justify-center mb-6 relative">
                <svg className="w-full h-full absolute top-0 left-0 -rotate-90">
                  <circle
                    cx="40"
                    cy="40"
                    r="36"
                    stroke="#c9a84c"
                    strokeWidth="4"
                    fill="none"
                    strokeDasharray={2 * Math.PI * 36}
                    strokeDashoffset={
                      2 * Math.PI * 36 * (1 - confirmCountdown / 3)
                    }
                    className="transition-all duration-1000 ease-linear"
                  />
                </svg>
                <div className="text-3xl font-black text-[#c9a84c] animate-pulse">
                  {confirmCountdown}
                </div>
              </div>

              <h2 className="text-2xl font-black text-slate-900 mb-2">
                Processing Booking
              </h2>
              <p className="text-sm font-bold text-slate-500">
                Please wait while we confirm your reservation...
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const StatPill: React.FC<{
  label: string;
  count: number;
  colorClass: string;
}> = ({ label, count, colorClass }) => (
  <div
    className={cn(
      "flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-display font-bold border shrink-0",
      colorClass,
    )}
  >
    <span className="opacity-70">●</span> {label}{" "}
    <strong className="ml-0.5 text-sm">{count}</strong>
  </div>
);

const TabButton: React.FC<{
  label: string;
  isActive: boolean;
  onClick: () => void;
  badge: number;
  isDisabled?: boolean;
  isLocked?: boolean;
}> = ({ label, isActive, onClick, isDisabled, isLocked }) => (
  <button
    onClick={onClick}
    className={cn(
      "px-4 py-2 font-display text-sm font-bold whitespace-nowrap border-b-[3px] transition-all relative mb-[-2px]",
      isActive
        ? "text-[#c9a84c] border-[#c9a84c]"
        : "text-[#777] border-transparent hover:text-[#f0f0f0]",
      isDisabled && "grayscale opacity-40 cursor-not-allowed",
      isLocked && "grayscale opacity-70",
    )}
  >
    <div className="flex items-center gap-2">
      {label}
      {isLocked && <Lock size={10} className="text-slate-400" />}
    </div>
  </button>
);

const LuminaStat: React.FC<{ label: string; count: number; color: string }> = ({
  label,
  count,
  color,
}) => (
  <div className="bg-[#13131a] border border-[#2a2a38] rounded-lg px-4 py-2 font-display text-xs">
    {label} <strong className={cn("text-xl ml-1.5", color)}>{count}</strong>
  </div>
);
