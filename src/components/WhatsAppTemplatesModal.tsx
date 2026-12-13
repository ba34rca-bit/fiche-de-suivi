import { useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { buildWhatsAppUrl } from '../lib/validation';
import type { WhatsAppTemplate } from '../lib/whatsappTemplates';
import type { UiLang } from '../types';

interface WhatsAppTemplatesModalProps {
  clientName: string;
  clientPhone: string;
  templates: WhatsAppTemplate[];
  uiLang: UiLang;
  onClose: () => void;
}

export function WhatsAppTemplatesModal({
  clientName,
  clientPhone,
  templates,
  uiLang,
  onClose,
}: WhatsAppTemplatesModalProps) {
  const isFr = uiLang === 'fr';
  const [selectedId, setSelectedId] = useState(templates[0]?.id ?? '');
  const [message, setMessage] = useState(templates[0]?.message ?? '');

  const selectTemplate = (tpl: WhatsAppTemplate) => {
    setSelectedId(tpl.id);
    setMessage(tpl.message);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-3 sm:p-5">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-950">
              {isFr ? 'Messages WhatsApp prêts' : 'رسائل واتساب جاهزة'}
            </h3>
            <p className="text-xs text-slate-500">
              {clientName} {clientPhone ? `· ${clientPhone}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => selectTemplate(tpl)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  selectedId === tpl.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <label className="block">
            <span className="block text-[11px] font-medium text-slate-500 mb-1">
              {isFr ? 'Modifiez le message avant l’envoi si nécessaire :' : 'يمكنك تعديل الرسالة قبل الإرسال:'}
            </span>
            <textarea
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2.5 text-xs leading-relaxed border border-slate-200 rounded-xl focus:outline-none focus:border-slate-900"
            />
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200"
            >
              {isFr ? 'Fermer' : 'إغلاق'}
            </button>
            <a
              href={buildWhatsAppUrl(clientPhone, message)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-xl hover:bg-emerald-800"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {isFr ? 'Envoyer sur WhatsApp' : 'إرسال عبر واتساب'}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
