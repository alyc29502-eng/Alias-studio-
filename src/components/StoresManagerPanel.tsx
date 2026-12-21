import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Pencil,
  Plus,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  Upload,
  BookOpen,
} from 'lucide-react';
import { Book } from '../types/book';
import {
  BookStoreListing,
  ConnectedStore,
  SALES_PLATFORMS,
  STORE_CURRENCY_LABELS,
  STORE_STATUS_META,
  SalesPlatformId,
  StoreCurrency,
  StoreStatus,
  buildStoreBioKit,
  exportStoresBackupJson,
  getPlatformInfo,
  importStoresBackupJson,
  loadBookStoreListings,
  loadConnectedStores,
  saveBookStoreListings,
  saveConnectedStores,
} from '../utils/salesStores';
import { sanitizeStoreUrl } from '../utils/storeCta';
import { triggerReliableFileDownload } from '../utils/fileDownload';
import { markLaunchChecklistStep } from '../utils/bookLaunchTracker';

interface StoresManagerPanelProps {
  books: Book[];
  onBack?: () => void;
  onUpdateBook?: (updatedBook: Book) => void;
  onOpenBookDownloads?: (book: Book) => void;
}

export const StoresManagerPanel: React.FC<StoresManagerPanelProps> = ({
  books,
  onBack,
  onUpdateBook,
  onOpenBookDownloads,
}) => {
  const [activeTab, setActiveTab] = useState<'stores' | 'books' | 'platforms'>('stores');
  const [stores, setStores] = useState<ConnectedStore[]>(() => loadConnectedStores());
  const [listings, setListings] = useState<BookStoreListing[]>(() => loadBookStoreListings());
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Add / Edit store form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [platformId, setPlatformId] = useState<SalesPlatformId>('chariow');
  const [shopName, setShopName] = useState('');
  const [shopUrl, setShopUrl] = useState('');
  const [handle, setHandle] = useState('');
  const [currency, setCurrency] = useState<StoreCurrency>('XOF');
  const [commissionPercent, setCommissionPercent] = useState('0');
  const [status, setStatus] = useState<StoreStatus>('active');
  const [notes, setNotes] = useState('');

  // Book linking form state
  const [selectedBookId, setSelectedBookId] = useState<string>(() => books[0]?.id || '');
  const [selectedStoreId, setSelectedStoreId] = useState<string>(() => stores[0]?.id || '');
  const [productUrl, setProductUrl] = useState('');
  const [productPrice, setProductPrice] = useState('');
  const [productCurrency, setProductCurrency] = useState<StoreCurrency>('XOF');
  const [isPublished, setIsPublished] = useState(true);

  useEffect(() => {
    if (!selectedBookId && books.length > 0) setSelectedBookId(books[0].id);
  }, [books, selectedBookId]);

  useEffect(() => {
    if (!selectedStoreId && stores.length > 0) {
      setSelectedStoreId(stores[0].id);
      setProductCurrency(stores[0].currency);
    }
  }, [stores, selectedStoreId]);

  const showTempNotice = (msg: string) => {
    setErrorMsg(null);
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2800);
  };

  const resetForm = (prefillPlatform?: SalesPlatformId) => {
    const targetPlatform = prefillPlatform || 'chariow';
    const info = getPlatformInfo(targetPlatform);
    setEditingId(null);
    setPlatformId(targetPlatform);
    setShopName('');
    setShopUrl('');
    setHandle('');
    setCurrency(info.defaultCurrency);
    setCommissionPercent('0');
    setStatus('active');
    setNotes('');
  };

  const openNewStoreForm = (prefillPlatform?: SalesPlatformId) => {
    resetForm(prefillPlatform);
    setErrorMsg(null);
    setShowForm(true);
    setActiveTab('stores');
  };

  const openEditStoreForm = (store: ConnectedStore) => {
    setEditingId(store.id);
    setPlatformId(store.platformId);
    setShopName(store.shopName);
    setShopUrl(store.shopUrl);
    setHandle(store.handle);
    setCurrency(store.currency);
    setCommissionPercent(String(store.commissionPercent || 0));
    setStatus(store.status);
    setNotes(store.notes);
    setErrorMsg(null);
    setShowForm(true);
    setActiveTab('stores');
  };

  const handleSaveStore = (e: React.FormEvent) => {
    e.preventDefault();
    const info = getPlatformInfo(platformId);
    const cleanName = shopName.trim() || `Ma boutique ${info.name}`;
    const cleanUrl = sanitizeStoreUrl(shopUrl);
    if (shopUrl.trim() && !cleanUrl) {
      setErrorMsg('Entrez un lien HTTPS valide (ex. https://chariow.com/ma-boutique).');
      return;
    }

    const now = new Date().toISOString();
    const fee = Math.min(95, Math.max(0, Number(commissionPercent.replace(',', '.')) || 0));

    let next: ConnectedStore[];
    if (editingId) {
      next = stores.map((s) =>
        s.id === editingId
          ? {
              ...s,
              platformId,
              shopName: cleanName,
              shopUrl: cleanUrl,
              handle: handle.trim(),
              currency,
              commissionPercent: fee,
              status,
              notes: notes.trim(),
              updatedAt: now,
            }
          : s
      );
      showTempNotice(`Boutique « ${cleanName} » mise à jour.`);
    } else {
      const created: ConnectedStore = {
        id: `store_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        platformId,
        shopName: cleanName,
        shopUrl: cleanUrl,
        handle: handle.trim(),
        currency,
        commissionPercent: fee,
        status,
        isPrimary: stores.length === 0,
        notes: notes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      next = [created, ...stores];
      if (!selectedStoreId) setSelectedStoreId(created.id);
      showTempNotice(`Boutique « ${cleanName} » ajoutée.`);
    }

    const saved = saveConnectedStores(next);
    setStores(saved);
    setShowForm(false);
    resetForm();
  };

  const handleSetPrimary = (storeId: string) => {
    const next = saveConnectedStores(
      stores.map((s) => ({ ...s, isPrimary: s.id === storeId }))
    );
    setStores(next);
    showTempNotice('Boutique principale mise à jour (pré-remplie pour vos nouveaux livres).');
  };

  const handleDeleteStore = (storeId: string) => {
    const nextStores = saveConnectedStores(stores.filter((s) => s.id !== storeId));
    const nextListings = saveBookStoreListings(listings.filter((l) => l.storeId !== storeId));
    setStores(nextStores);
    setListings(nextListings);
    showTempNotice('Boutique retirée.');
  };

  const handleApplyStoreToAllBooks = (store: ConnectedStore) => {
    if (!onUpdateBook || books.length === 0) return;
    let count = 0;
    for (const book of books) {
      if (book.isUserCreation) {
        onUpdateBook({
          ...book,
          storeName: store.shopName,
          storeUrl: store.shopUrl,
          updatedAt: new Date().toISOString(),
        });
        count += 1;
      }
    }
    showTempNotice(
      count > 0
        ? `Boutique « ${store.shopName} » appliquée à ${count} livre${count > 1 ? 's' : ''} créé${count > 1 ? 's' : ''}.`
        : 'Aucun livre créé à mettre à jour pour le moment.'
    );
  };

  const handleSaveListing = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookId || !selectedStoreId) {
      setErrorMsg('Choisissez un livre et une boutique.');
      return;
    }
    const cleanUrl = sanitizeStoreUrl(productUrl);
    if (productUrl.trim() && !cleanUrl) {
      setErrorMsg('Indiquez un lien produit HTTPS valide.');
      return;
    }
    const numericPrice = Math.max(0, Number(productPrice.replace(',', '.')) || 0);
    const now = new Date().toISOString();

    const existingIdx = listings.findIndex(
      (l) => l.bookId === selectedBookId && l.storeId === selectedStoreId
    );
    let next: BookStoreListing[];
    if (existingIdx >= 0) {
      next = listings.map((l, idx) =>
        idx === existingIdx
          ? {
              ...l,
              productUrl: cleanUrl,
              price: numericPrice,
              currency: productCurrency,
              isPublished,
              updatedAt: now,
            }
          : l
      );
    } else {
      next = [
        {
          id: `list_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          bookId: selectedBookId,
          storeId: selectedStoreId,
          productUrl: cleanUrl,
          price: numericPrice,
          currency: productCurrency,
          isPublished,
          updatedAt: now,
        },
        ...listings,
      ];
    }

    const saved = saveBookStoreListings(next);
    setListings(saved);

    const store = stores.find((s) => s.id === selectedStoreId);
    const book = books.find((b) => b.id === selectedBookId);
    if (store && book && onUpdateBook) {
      onUpdateBook({
        ...book,
        storeName: store.shopName,
        storeUrl: cleanUrl || store.shopUrl,
        updatedAt: now,
      });
    }
    if (isPublished && cleanUrl) {
      markLaunchChecklistStep(selectedBookId, 'bioLinkLive', true);
    }
    setProductUrl('');
    showTempNotice('Livre lié à votre boutique !');
  };

  const handleDeleteListing = (listingId: string) => {
    setListings(saveBookStoreListings(listings.filter((l) => l.id !== listingId)));
    showTempNotice('Association retirée.');
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showTempNotice(label);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setErrorMsg('Copie automatique impossible sur ce navigateur.');
    }
  };

  const handleExportBackup = async () => {
    const raw = exportStoresBackupJson();
    const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
    await triggerReliableFileDownload(blob, 'alias_mes_boutiques.json', 'application/json;charset=utf-8');
    showTempNotice('Sauvegarde JSON de vos boutiques prête.');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const restored = importStoresBackupJson(text);
      setStores(restored.stores);
      setListings(restored.listings);
      showTempNotice(`${restored.stores.length} boutique(s) restaurée(s).`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Impossible de lire ce fichier de sauvegarde.');
    }
  };

  const activeStoresCount = useMemo(
    () => stores.filter((s) => s.status === 'active').length,
    [stores]
  );

  const platformInfo = getPlatformInfo(platformId);

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-5 max-w-4xl mx-auto w-full pb-28 space-y-5 text-slate-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 transition-colors shrink-0"
              aria-label="Retour"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-serif font-bold text-white flex items-center gap-2 truncate">
              <Store className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>Mes boutiques & ventes</span>
            </h1>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Reliez votre application à Chariow, Maketou, Selar, Gumroad, Amazon KDP et vos autres boutiques.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openNewStoreForm()}
          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg shadow-emerald-600/20 shrink-0"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>Ajouter une boutique</span>
        </button>
      </header>

      {/* Honest Security Note */}
      <div className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800 flex items-start gap-2.5 text-[11px] text-slate-300 leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <span>
          Aucun mot de passe ni clé secrète n’est demandé : vos boutiques sont reliées par leurs liens officiels HTTPS pour pré-remplir automatiquement la page « Boutique officielle » de vos e-books et vos liens de vente en bio.
        </span>
      </div>

      {/* Quick KPI Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800 text-center">
          <div className="text-lg font-bold text-white tabular-nums">{stores.length}</div>
          <div className="text-[10px] text-slate-400">Boutiques liées</div>
        </div>
        <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800 text-center">
          <div className="text-lg font-bold text-emerald-300 tabular-nums">{activeStoresCount}</div>
          <div className="text-[10px] text-slate-400">Actives</div>
        </div>
        <div className="p-3 rounded-2xl bg-slate-900/80 border border-slate-800 text-center">
          <div className="text-lg font-bold text-indigo-300 tabular-nums">{listings.length}</div>
          <div className="text-[10px] text-slate-400">Livres associés</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-900 border border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('stores')}
          className={`py-2 px-2 rounded-xl text-xs font-semibold transition-colors ${
            activeTab === 'stores' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Mes boutiques ({stores.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('books')}
          className={`py-2 px-2 rounded-xl text-xs font-semibold transition-colors ${
            activeTab === 'books' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Livres liés ({listings.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('platforms')}
          className={`py-2 px-2 rounded-xl text-xs font-semibold transition-colors ${
            activeTab === 'platforms' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Plateformes
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: MY CONNECTED STORES */}
      {activeTab === 'stores' && (
        <div className="space-y-4">
          {showForm && (
            <form
              onSubmit={handleSaveStore}
              className="p-4 sm:p-5 rounded-3xl bg-slate-900 border border-emerald-500/40 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">
                  {editingId ? 'Modifier la boutique' : 'Connecter une nouvelle boutique'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    resetForm();
                  }}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Fermer
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Plateforme de vente
                  </label>
                  <select
                    value={platformId}
                    onChange={(e) => {
                      const nextId = e.target.value as SalesPlatformId;
                      setPlatformId(nextId);
                      setCurrency(getPlatformInfo(nextId).defaultCurrency);
                    }}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    {SALES_PLATFORMS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.regionLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Nom de votre boutique
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder={`Ex. Éditions ${platformInfo.name}`}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Lien public de votre boutique (HTTPS)
                  </label>
                  <input
                    type="url"
                    value={shopUrl}
                    onChange={(e) => setShopUrl(e.target.value)}
                    placeholder={platformInfo.urlPlaceholder}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Identifiant / Pseudo (optionnel)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="Ex. @maboutique"
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Devise
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as StoreCurrency)}
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    >
                      {Object.entries(STORE_CURRENCY_LABELS).map(([code, label]) => (
                        <option key={code} value={code}>
                          {label} ({code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Frais (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="95"
                      step="0.5"
                      value={commissionPercent}
                      onChange={(e) => setCommissionPercent(e.target.value)}
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Statut
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as StoreStatus)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="active">Active</option>
                    <option value="setup">En préparation</option>
                    <option value="paused">En pause</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Notes (optionnel)
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ex. Paiement Mobile Money activé"
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    resetForm();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{editingId ? 'Mettre à jour' : 'Enregistrer la boutique'}</span>
                </button>
              </div>
            </form>
          )}

          {stores.length === 0 ? (
            <div className="p-6 rounded-3xl bg-slate-900/60 border border-dashed border-slate-700 text-center space-y-3">
              <Store className="w-8 h-8 text-slate-500 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">Aucune boutique ajoutée</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  Ajoutez votre boutique Chariow, Maketou, Selar, Gumroad ou Amazon KDP pour la relier automatiquement à vos livres et vos liens en bio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openNewStoreForm('chariow')}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Lier ma première boutique</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {stores.map((store) => {
                const info = getPlatformInfo(store.platformId);
                const statusMeta = STORE_STATUS_META[store.status];
                const linkedCount = listings.filter((l) => l.storeId === store.id).length;
                const cleanUrl = sanitizeStoreUrl(store.shopUrl);

                return (
                  <article
                    key={store.id}
                    className={`p-4 rounded-2xl bg-slate-900/80 border space-y-3 ${
                      store.isPrimary ? 'border-emerald-500/45' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white truncate">
                            {store.shopName}
                          </span>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${info.accentClass}`}>
                            {info.name}
                          </span>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${statusMeta.badgeClass}`}>
                            {statusMeta.label}
                          </span>
                          {store.isPrimary && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-500/35 text-indigo-200 inline-flex items-center gap-1">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              Principale
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 break-all">
                          {cleanUrl || 'Lien boutique à renseigner'} · {STORE_CURRENCY_LABELS[store.currency]}
                          {store.commissionPercent > 0 ? ` · ${store.commissionPercent}% frais` : ''}
                          {linkedCount > 0 ? ` · ${linkedCount} livre${linkedCount > 1 ? 's' : ''}` : ''}
                        </p>
                        {store.notes && (
                          <p className="text-[11px] text-slate-300 leading-snug">{store.notes}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditStoreForm(store)}
                          className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                          aria-label="Modifier la boutique"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStore(store.id)}
                          className="p-2 rounded-lg bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300"
                          aria-label="Supprimer la boutique"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                      {cleanUrl && (
                        <a
                          href={cleanUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Ouvrir la boutique</span>
                        </a>
                      )}
                      {info.dashboardUrl && (
                        <a
                          href={info.dashboardUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Tableau de bord</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            `bio_${store.id}`,
                            buildStoreBioKit(store),
                            'Texte bio + lien boutique copié !'
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        {copiedKey === `bio_${store.id}` ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Copier lien bio</span>
                      </button>
                      {!store.isPrimary && (
                        <button
                          type="button"
                          onClick={() => handleSetPrimary(store.id)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-200 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Star className="w-3 h-3" />
                          <span>Définir principale</span>
                        </button>
                      )}
                      {onUpdateBook && books.some((b) => b.isUserCreation) && (
                        <button
                          type="button"
                          onClick={() => handleApplyStoreToAllBooks(store)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[11px] font-medium"
                        >
                          Appliquer à mes livres
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Backup / Restore Row */}
          <div className="p-3.5 rounded-2xl bg-slate-900/50 border border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-[11px] text-slate-400">
              Sauvegardez ou transférez vos boutiques entre téléphone et navigateur.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                disabled={stores.length === 0}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Download className="w-3 h-3" />
                <span>Exporter</span>
              </button>
              <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportBackup(f);
                    e.target.value = '';
                  }}
                />
                <Upload className="w-3 h-3" />
                <span>Importer</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LINK BOOKS TO STORES */}
      {activeTab === 'books' && (
        <div className="space-y-4">
          {stores.length === 0 ? (
            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 text-center space-y-2.5">
              <p className="text-xs text-slate-300">
                Ajoutez d’abord au moins une boutique dans l’onglet « Mes boutiques » pour y associer vos livres.
              </p>
              <button
                type="button"
                onClick={() => openNewStoreForm()}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Ajouter une boutique
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSaveListing}
              className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3"
            >
              <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-indigo-400" />
                <span>Associer un livre à une boutique</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Livre</label>
                  <select
                    value={selectedBookId}
                    onChange={(e) => setSelectedBookId(e.target.value)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    {books.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Boutique</label>
                  <select
                    value={selectedStoreId}
                    onChange={(e) => {
                      setSelectedStoreId(e.target.value);
                      const st = stores.find((s) => s.id === e.target.value);
                      if (st) setProductCurrency(st.currency);
                    }}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shopName} ({getPlatformInfo(s.platformId).name})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Lien direct de la fiche produit (optionnel)
                  </label>
                  <input
                    type="url"
                    value={productUrl}
                    onChange={(e) => setProductUrl(e.target.value)}
                    placeholder="https://chariow.com/produit/mon-ebook"
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Prix affiché</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={productPrice}
                    onChange={(e) => setProductPrice(e.target.value)}
                    placeholder="Ex. 5000 ou 9.90"
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Devise</label>
                  <select
                    value={productCurrency}
                    onChange={(e) => setProductCurrency(e.target.value as StoreCurrency)}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                  >
                    {Object.entries(STORE_CURRENCY_LABELS).map(([code, label]) => (
                      <option key={code} value={code}>
                        {label} ({code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="rounded accent-emerald-500"
                  />
                  <span>Déjà en ligne / prêt à vendre</span>
                </label>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Associer ce livre</span>
                </button>
              </div>
            </form>
          )}

          {listings.length > 0 && (
            <div className="space-y-2.5">
              {listings.map((listing) => {
                const book = books.find((b) => b.id === listing.bookId);
                const store = stores.find((s) => s.id === listing.storeId);
                if (!store) return null;
                const targetUrl = sanitizeStoreUrl(listing.productUrl) || sanitizeStoreUrl(store.shopUrl);
                return (
                  <div
                    key={listing.id}
                    className="p-3.5 rounded-2xl bg-slate-900/75 border border-slate-800 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-semibold text-white flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="truncate">{book?.title || 'Livre supprimé'}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {store.shopName} ({getPlatformInfo(store.platformId).name})
                          {listing.price > 0
                            ? ` · ${listing.price.toLocaleString('fr-FR')} ${STORE_CURRENCY_LABELS[listing.currency]}`
                            : ''}
                          {' · '}
                          <span className={listing.isPublished ? 'text-emerald-300' : 'text-amber-300'}>
                            {listing.isPublished ? 'En ligne' : 'Brouillon'}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteListing(listing.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400"
                        aria-label="Retirer l'association"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {targetUrl && (
                        <a
                          href={targetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Ouvrir la fiche</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            `kit_${listing.id}`,
                            buildStoreBioKit(store, book, listing),
                            'Kit bio + lien produit copié !'
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        {copiedKey === `kit_${listing.id}` ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Copier kit vente</span>
                      </button>
                      {book && onOpenBookDownloads && (
                        <button
                          type="button"
                          onClick={() => onOpenBookDownloads(book)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>Fichiers PDF/EPUB</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SUPPORTED PLATFORMS CATALOG */}
      {activeTab === 'platforms' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SALES_PLATFORMS.map((p) => {
            const connectedCount = stores.filter((s) => s.platformId === p.id).length;
            return (
              <div
                key={p.id}
                className="p-4 rounded-2xl bg-slate-900/75 border border-slate-800 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-md border ${p.accentClass}`}>
                      {p.name}
                    </span>
                    <span className="text-[10px] text-slate-400">{p.regionLabel}</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{p.summary}</p>
                  <p className="text-[10px] text-slate-500">
                    Formats conseillés : {p.recommendedFormats.join(', ')} · {p.typicalFeeHint}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openNewStoreForm(p.id)}
                    className="flex-1 py-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{connectedCount > 0 ? `Ajouter (${connectedCount})` : 'Connecter'}</span>
                  </button>
                  {p.officialUrl && (
                    <a
                      href={p.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Site</span>
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
