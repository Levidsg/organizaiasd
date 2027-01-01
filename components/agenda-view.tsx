"use client";

import React from "react";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR, { mutate as globalMutate } from "swr";
import { notifyChange } from "@/lib/realtime";
import { Plus, Pencil, Trash2, AlertTriangle, List, CalendarDays, Clock, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { calledOffNotice, formatLongDate } from "@/lib/comissao";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";

const MONTHS = [
  { value: "all", label: "Todos os meses" },
  { value: "1", label: "Janeiro" },
  { value: "2", label: "Fevereiro" },
  { value: "3", label: "Março" },
  { value: "4", label: "Abril" },
  { value: "5", label: "Maio" },
  { value: "6", label: "Junho" },
  { value: "7", label: "Julho" },
  { value: "8", label: "Agosto" },
  { value: "9", label: "Setembro" },
  { value: "10", label: "Outubro" },
  { value: "11", label: "Novembro" },
  { value: "12", label: "Dezembro" },
];

const MONTH_NAMES: Record<number, string> = {
  1: "Janeiro",
  2: "Fevereiro",
  3: "Março",
  4: "Abril",
  5: "Maio",
  6: "Junho",
  7: "Julho",
  8: "Agosto",
  9: "Setembro",
  10: "Outubro",
  11: "Novembro",
  12: "Dezembro",
};

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/** Recarrega todas as listas de eventos (filtrada e a usada para conflitos) e avisa outros dispositivos. */
function refreshEvents() {
  globalMutate((key) => typeof key === "string" && key.startsWith("/api/events"));
  notifyChange("events");
}

interface Department {
  id: string;
  name: string;
  color: string;
}

interface EventItem {
  id: string;
  month: number;
  event_date: string;
  event_time: string | null;
  event_location?: string | null;
  activity: string;
  department_id: string | null;
  year: number;
  departments: Department | null;
  is_comissao: boolean;
}

export function AgendaView() {
  const currentYear = new Date().getFullYear();
  const currentMonth = (new Date().getMonth() + 1).toString();
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedDept, setSelectedDept] = useState("all");
  const [selectedYear, setSelectedYear] = useState(currentYear.toString());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [detailEvent, setDetailEvent] = useState<EventItem | null>(null);
  const [form, setForm] = useState({
    event_date: "",
    event_time: "",
    event_location: "",
    activity: "",
    department_id: "",
    is_comissao: false,
  });
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);
  const [forceCreate, setForceCreate] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  // Dia tocado no calendário (celular): os eventos dele aparecem abaixo do calendário.
  const [selectedDay, setSelectedDay] = useState(() => localIsoDate(new Date()));

  const { data: departments } = useSWR<Department[]>(
    "/api/departments",
    fetcher,
  );
  const { data: events } = useSWR<EventItem[]>(
    `/api/events?month=${selectedMonth}&year=${selectedYear}&department_id=${selectedDept}`,
    fetcher,
  );

  // Fetch ALL events for conflict detection (no filters)
  const { data: allEvents } = useSWR<EventItem[]>(
    "/api/events?month=all&year=&department_id=all",
    fetcher,
  );

  // Veio de uma notificação (/?evento=ID): vai ao mês do evento e abre os detalhes.
  const router = useRouter();
  const linkedEventId = useSearchParams().get("evento");
  useEffect(() => {
    if (!linkedEventId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/events?id=${encodeURIComponent(linkedEventId)}`);
        if (!res.ok) throw new Error(String(res.status));
        const event: EventItem | null = await res.json();
        if (cancelled) return;
        if (event) {
          setSelectedYear(event.year.toString());
          setSelectedMonth(event.month.toString());
          setSelectedDept("all");
          setSelectedDay(event.event_date);
          setDetailEvent(event);
        } else {
          toast.info("Este evento não está mais na agenda.");
        }
      } catch {
        if (cancelled) return;
        toast.error("Não foi possível abrir os detalhes do evento.");
      }
      // Limpa o endereço para não reabrir ao recarregar a página.
      router.replace("/", { scroll: false });
    })();
    return () => {
      cancelled = true;
    };
  }, [linkedEventId, router]);

  function checkConflict(date: string) {
    if (!date || !allEvents) {
      setConflictWarning(null);
      return;
    }
    const sameDateEvents = allEvents.filter(
      (ev) =>
        ev.event_date === date && (!editingEvent || ev.id !== editingEvent.id),
    );
    if (sameDateEvents.length > 0) {
      const deptNames = sameDateEvents
        .map((ev) => ev.departments?.name || "Sem departamento")
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(", ");
      const activities = sameDateEvents.map((ev) => ev.activity).join("; ");
      setConflictWarning(
        `Já existe(m) evento(s) nesta data: "${activities}" (${deptNames}). Deseja agendar mesmo assim?`,
      );
    } else {
      setConflictWarning(null);
    }
    setForceCreate(false);
  }

  function openCreate() {
    setEditingEvent(null);
    setForm({
      event_date: "",
      event_time: "",
      event_location: "",
      activity: "",
      department_id: "",
      is_comissao: false,
    });
    setConflictWarning(null);
    setForceCreate(false);
    setDialogOpen(true);
  }

  function openEdit(event: EventItem) {
    setEditingEvent(event);
    setForm({
      event_date: event.event_date,
      event_time: event.event_time || "",
      event_location: event.event_location || "",
      activity: event.activity,
      department_id: event.department_id || "",
      is_comissao: event.is_comissao || false,
    });
    setConflictWarning(null);
    setForceCreate(false);
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.is_comissao && !form.department_id) {
      toast.error("Selecione um departamento para o evento.");
      return;
    }
    const method = editingEvent ? "PUT" : "POST";
    // Só manda o local quando mudou.
    const locationChanged = form.event_location.trim() !== (editingEvent?.event_location || "");
    const body = {
      ...form,
      event_location: locationChanged ? form.event_location : undefined,
      id: editingEvent?.id,
    };

    const res = await fetch("/api/events", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      toast.success(editingEvent ? "Evento atualizado" : "Evento criado");
      refreshEvents();
      setDialogOpen(false);
    } else {
      const errData = await res.json().catch(() => ({}));
      console.error("Event save error:", errData);
      toast.error(`Erro ao salvar: ${errData.error || res.statusText}`);
    }
  }

  async function handleDelete(event: EventItem) {
    const id = event.id;
    const now = new Date();
    const willNotify = calledOffNotice(event, null, { date: localIsoDate(now), time: now.toTimeString().slice(0, 5) });
    const question = willNotify
      ? "Remover esta comissão? Quem ativou as notificações será avisado do cancelamento."
      : "Remover este evento?";
    if (!window.confirm(question)) return;
    const res = await fetch(`/api/events?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Evento removido");
      refreshEvents();
    } else {
      toast.error("Erro ao remover evento.");
    }
  }

  // Group events by month for display
  const groupedEvents: Record<number, EventItem[]> = {};
  if (events) {
    for (const event of events) {
      if (!groupedEvents[event.month]) groupedEvents[event.month] = [];
      groupedEvents[event.month].push(event);
    }
  }

  const sortedMonths = Object.keys(groupedEvents)
    .map(Number)
    .sort((a, b) => a - b);

  return (
    <div className="p-4 md:p-6 w-full">
      <div className="flex flex-col gap-4 md:gap-6">
        <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-serif text-2xl md:text-[28px] md:leading-9 font-semibold text-foreground">
            Agenda da Igreja
          </h1>
          <p className="hidden sm:block text-sm text-muted-foreground">
            Os eventos da igreja, mês a mês
          </p>
        </div>
          <Button onClick={openCreate} size="sm" className="shrink-0 gap-1">
            <Plus className="h-4 w-4" />
            <span className="sm:hidden">Novo</span>
            <span className="hidden sm:inline">Novo evento</span>
          </Button>
        </div>

        <Card>
          <CardHeader className="p-3 sm:p-6 sm:pb-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <CardTitle className="hidden lg:block text-lg text-card-foreground">
                Eventos
              </CardTitle>
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto">
                <div className="flex gap-2">
                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger className="w-[92px] shrink-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[currentYear - 1, currentYear, currentYear + 1].map(
                      (y) => (
                        <SelectItem key={y} value={y.toString()}>
                          {y}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
                <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                  <SelectTrigger className="flex-1 sm:w-[140px] sm:flex-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MONTHS.map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                </div>
                <div className="flex gap-2">
                <Select value={selectedDept} onValueChange={setSelectedDept}>
                  <SelectTrigger className="flex-1 min-w-0 sm:w-[240px] sm:flex-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os departamentos</SelectItem>
                    {departments?.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex items-center border rounded-md p-0.5 bg-muted/30 shrink-0">
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className={cn("h-8 w-9 px-2", viewMode === "list" && "bg-background shadow-sm")} 
                    onClick={() => setViewMode("list")}
                    title="Visualizar em lista"
                  >
                    <List className="h-4 w-4" />
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="sm" 
                    className={cn("h-8 w-9 px-2", viewMode === "calendar" && "bg-background shadow-sm")} 
                    onClick={() => setViewMode("calendar")}
                    title="Visualizar em calendário"
                  >
                    <CalendarDays className="h-4 w-4" />
                  </Button>
                </div>
                </div>
                <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>
                        {editingEvent ? "Editar evento" : "Novo evento"}
                      </DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={form.is_comissao}
                        className={cn(
                          "flex items-center text-left w-full gap-3 px-3 py-2.5 rounded-lg border transition-colors",
                          form.is_comissao ? "border-red-500 bg-red-50 dark:bg-red-950" : "border-input hover:bg-muted/50",
                        )}
                        onClick={() => {
                          const isNowComissao = !form.is_comissao;
                          setForm({
                            ...form,
                            is_comissao: isNowComissao,
                            department_id: isNowComissao ? "" : form.department_id,
                            activity: isNowComissao ? "Comissão" : form.activity === "Comissão" ? "" : form.activity,
                          });
                        }}
                      >
                        <AlertTriangle className={cn("h-5 w-5 shrink-0", form.is_comissao ? "text-red-600 dark:text-red-400" : "text-muted-foreground")} />
                        <span className="flex flex-col flex-1 min-w-0">
                          <span className={cn("font-semibold text-sm", form.is_comissao ? "text-red-600 dark:text-red-400" : "text-foreground")}>
                            É uma comissão
                          </span>
                        </span>
                        <span className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", form.is_comissao ? "bg-red-500" : "bg-muted-foreground/30")}>
                          <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", form.is_comissao ? "left-[22px]" : "left-0.5")} />
                        </span>
                      </button>

                      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
                        <div className="flex flex-col gap-1.5 min-w-0">
                          <Label>Data</Label>
                          <Input
                            type="date"
                            className="min-w-0 appearance-none"
                            value={form.event_date}
                            onChange={(e) => {
                              setForm({ ...form, event_date: e.target.value });
                              checkConflict(e.target.value);
                            }}
                            required
                          />
                        </div>
                        <div className="flex flex-col gap-1.5 min-w-0">
                          <Label>Horário</Label>
                          <Input
                            type="time"
                            className="min-w-0 appearance-none"
                            value={form.event_time}
                            onChange={(e) => setForm({ ...form, event_time: e.target.value })}
                          />
                        </div>
                      </div>
                      {conflictWarning && !forceCreate && (
                        <Alert className="border-amber-400 bg-amber-50 py-2.5">
                          <AlertTriangle className="h-4 w-4 text-amber-600" />
                          <AlertDescription className="text-amber-800 text-sm">
                            {conflictWarning}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="mt-2 border-amber-400 text-amber-700 hover:bg-amber-100 hover:text-amber-800 bg-transparent"
                              onClick={() => setForceCreate(true)}
                            >
                              Sim, agendar mesmo assim
                            </Button>
                          </AlertDescription>
                        </Alert>
                      )}
                      <div className="flex flex-col gap-1.5">
                        <Label>Evento / Atividade</Label>
                        <Input
                          value={form.activity}
                          onChange={(e) => setForm({ ...form, activity: e.target.value })}
                          placeholder="Descrição do evento"
                          required
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="event-location">
                          Local <span className="font-normal text-muted-foreground">(opcional)</span>
                        </Label>
                        <Input
                          id="event-location"
                          value={form.event_location}
                          onChange={(e) => setForm({ ...form, event_location: e.target.value })}
                          placeholder="Ex.: Escola"
                        />
                      </div>
                      {!form.is_comissao && (
                        <div className="flex flex-col gap-1.5">
                          <Label>
                            Departamento <span className="text-destructive">*</span>
                          </Label>
                          <Select value={form.department_id || undefined} onValueChange={(v) => setForm({ ...form, department_id: v })}>
                            <SelectTrigger >
                              <SelectValue placeholder="Selecione o departamento" />
                            </SelectTrigger>
                            <SelectContent>
                              {departments?.map((d) => (
                                <SelectItem key={d.id} value={d.id}>
                                  {d.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      <Button type="submit" className="w-full mt-1" disabled={!!conflictWarning && !forceCreate}>
                        {editingEvent ? "Salvar evento" : "Criar evento"}
                      </Button>
                    </form>
                  </DialogContent>
                </Dialog>
                <EventDetailDialog
                  event={detailEvent}
                  onClose={() => setDetailEvent(null)}
                  onEdit={(event) => {
                    setDetailEvent(null);
                    openEdit(event);
                  }}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-3 pt-0 sm:p-6 sm:pt-0">
            {sortedMonths.length === 0 ? (
              <div className="text-center py-12 text-sm text-muted-foreground">
                <p>Nenhum evento com esses filtros</p>
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                {sortedMonths.map((month) => {
                  const year = Number(selectedYear);
                  const daysInMonth = new Date(year, month, 0).getDate();
                  const firstDayOfMonth = new Date(year, month - 1, 1).getDay(); // 0 = Sunday
                  const blanks = Array.from({ length: firstDayOfMonth }, () => null);
                  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
                  // Completa a última semana com dias vazios.
                  const trailing = Array.from({ length: (7 - ((blanks.length + days.length) % 7)) % 7 }, () => null);
                  const calendarCells = [...blanks, ...days, ...trailing];
                  
                  return (
                    <div key={month}>
                      <h3 className="mb-3 font-serif text-lg font-semibold text-foreground">{MONTH_NAMES[month]}</h3>
                      
                      {viewMode === "calendar" ? (
                        <div className="grid grid-cols-7 gap-px bg-border rounded-xl overflow-hidden border">
                          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(day => (
                            <div key={day} className="bg-card py-2 px-0.5 sm:px-2 text-center sm:text-left text-[11px] sm:text-xs font-medium text-muted-foreground">
                              {day}
                            </div>
                          ))}
                          {calendarCells.map((day, idx) => {
                            if (!day) return <div key={`blank-${idx}`} className="bg-background min-h-[52px] sm:min-h-[100px] p-2" />;
                            
                            const dateString = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                            const dayEvents = groupedEvents[month]?.filter(e => e.event_date === dateString) || [];
                            const isToday = localIsoDate(new Date()) === dateString;
                            const isSelected = selectedDay === dateString;
                            
                            return (
                              <div key={`day-${day}`} onClick={() => setSelectedDay(dateString)} className={cn("bg-card min-h-[52px] sm:min-h-[100px] p-1 sm:p-2 flex flex-col items-center sm:items-stretch gap-1 transition-colors focus-within:ring-2 relative group cursor-pointer sm:cursor-default", isSelected && "ring-2 ring-inset ring-primary sm:ring-0")}>
                                <div className="flex justify-center sm:justify-between items-start w-full">
                                  <span className={cn("text-xs font-medium tabular-nums w-6 h-6 flex items-center justify-center rounded-full sm:mb-1", isToday ? "bg-primary text-primary-foreground" : "text-foreground/80")}>
                                    {day}
                                  </span>
                                  <Button variant="ghost" size="icon" className="hidden sm:inline-flex h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => {
                                    openCreate();
                                    setForm(prev => ({ ...prev, event_date: dateString }));
                                  }}>
                                    <Plus className="h-3 w-3" />
                                  </Button>
                                </div>
                                {/* Celular: só bolinhas coloridas; os detalhes aparecem abaixo ao tocar no dia */}
                                <div className="flex sm:hidden flex-wrap justify-center gap-0.5">
                                  {dayEvents.slice(0, 4).map(event => (
                                    <span key={event.id} className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: event.is_comissao ? "#dc2626" : event.departments?.color || "#94a3b8" }} />
                                  ))}
                                </div>
                                <div className="hidden sm:flex flex-col gap-1 w-full overflow-hidden">
                                  {dayEvents.map(event => (
                                    <div 
                                      key={event.id} 
                                      onClick={() => openEdit(event)} 
                                      className={cn(
                                        "text-xs truncate px-2 py-1 rounded-md cursor-pointer transition-colors", 
                                        event.is_comissao 
                                          ? "bg-red-50 hover:bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400 font-medium" 
                                          : "bg-muted hover:bg-border text-foreground"
                                      )}
                                      title={`${event.event_time || ''} - ${event.activity}${event.departments ? ` (${event.departments.name})` : ''}${event.event_location ? ` · ${event.event_location}` : ''}`}
                                    >
                                      <div className="flex items-center gap-1.5">
                                        {event.departments && !event.is_comissao && (
                                          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: event.departments.color }} />
                                        )}
                                        <div className="flex flex-col leading-tight truncate">
                                          <span className="truncate">{event.activity}</span>
                                          {event.event_time && <span className="text-[11px] tabular-nums opacity-70">{event.event_time}</span>}
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      {viewMode === "calendar" && selectedDay.startsWith(`${year}-${String(month).padStart(2, '0')}-`) && (
                        <div className="sm:hidden mt-3 rounded-lg border border-border overflow-hidden bg-card">
                          <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                            <span className="text-sm font-medium first-letter:uppercase">
                              {new Date(selectedDay + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" })}
                            </span>
                            <Button size="sm" variant="ghost" className="h-8 gap-1 text-primary" onClick={() => { openCreate(); setForm(prev => ({ ...prev, event_date: selectedDay })); }}>
                              <Plus className="h-4 w-4" /> Adicionar
                            </Button>
                          </div>
                          {(groupedEvents[month] || []).filter(e => e.event_date === selectedDay).length === 0 ? (
                            <p className="px-3 py-4 text-sm text-muted-foreground text-center">Nenhum evento neste dia.</p>
                          ) : (
                            <div className="divide-y divide-border">
                              {(groupedEvents[month] || []).filter(e => e.event_date === selectedDay).map(event => (
                                <MobileEventRow key={event.id} event={event} onEdit={() => openEdit(event)} onDelete={() => handleDelete(event)} />
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {viewMode === "list" && (
                        <div className="rounded-lg border border-border overflow-hidden bg-card">
                          <div className="hidden md:block">
                            <Table>
                            <TableHeader>
                              <TableRow className="hover:bg-transparent">
                                <TableHead className="w-[84px]">
                                  Data
                                </TableHead>
                                <TableHead className="w-[88px]">
                                  Horário
                                </TableHead>
                                <TableHead className="">
                                  Evento / Atividade
                                </TableHead>
                                <TableHead className="w-[240px]">
                                  Departamento
                                </TableHead>
                                <TableHead className="w-[100px] text-right">
                                  Ações
                                </TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {groupedEvents[month].map((event) => (
                                <TableRow
                                  key={event.id}
                                  className={
                                    event.is_comissao
                                      ? "bg-red-50 hover:bg-red-100/70 dark:bg-red-950"
                                      : "hover:bg-muted/30"
                                  }
                                >
                                  <TableCell className="py-2">
                                    <DayLeaf date={event.event_date} highlight={event.is_comissao} />
                                  </TableCell>
                                  <TableCell className="text-sm tabular-nums text-muted-foreground">
                                    {event.event_time?.slice(0, 5) || "–"}
                                  </TableCell>
                                  <TableCell className="text-[15px] font-medium text-foreground">
                                    {event.activity}
                                    {event.event_location && (
                                      <span className="mt-0.5 flex items-center gap-1 text-xs font-normal text-muted-foreground">
                                        <MapPin className="h-3 w-3 shrink-0" />
                                        {event.event_location}
                                      </span>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {event.is_comissao ? (
                                      <span className="text-sm font-medium text-red-700 dark:text-red-400">Comissão</span>
                                    ) : event.departments ? (
                                      <span className="flex items-center gap-2 text-sm text-foreground">
                                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: event.departments.color }} />
                                        {event.departments.name}
                                      </span>
                                    ) : (
                                      <span className="text-xs text-muted-foreground">
                                        -
                                      </span>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-right">
                                    <div className="flex items-center justify-end gap-1">
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-muted-foreground"
                                        onClick={() => openEdit(event)}
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                        <span className="sr-only">Editar</span>
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                        onClick={() => handleDelete(event)}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        <span className="sr-only">Remover</span>
                                      </Button>
                                    </div>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                            </Table>
                          </div>
                          
                          <div className="flex flex-col md:hidden divide-y divide-border">
                            {groupedEvents[month].map((event) => (
                              <MobileEventRow key={event.id} event={event} onEdit={() => openEdit(event)} onDelete={() => handleDelete(event)} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function localIsoDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Detalhes de um evento, aberto ao tocar na notificação. */
function EventDetailDialog({ event, onClose, onEdit }: { event: EventItem | null; onClose: () => void; onEdit: (event: EventItem) => void }) {
  if (!event) return null;
  const date = formatLongDate(event.event_date);
  const rows = [
    { icon: CalendarDays, label: "Data", value: date.charAt(0).toUpperCase() + date.slice(1) },
    { icon: Clock, label: "Horário", value: event.event_time ? event.event_time.slice(0, 5) : "A definir" },
    { icon: MapPin, label: "Local", value: event.event_location || "A definir" },
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="pr-6 text-left leading-snug">{event.activity}</DialogTitle>
        </DialogHeader>
        {event.is_comissao ? (
          <Badge variant="secondary" className="w-fit border-transparent bg-red-50 text-red-700 font-medium">
            Comissão
          </Badge>
        ) : event.departments ? (
          <Badge variant="outline" className="w-fit font-medium">
            <span className="w-2 h-2 rounded-full mr-1.5 inline-block" style={{ backgroundColor: event.departments.color }} />
            {event.departments.name}
          </Badge>
        ) : null}
        <dl className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {rows.map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-center gap-3 px-3 py-2.5">
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <dt className="w-16 shrink-0 text-sm text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words text-sm font-medium text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1 gap-1.5" onClick={() => onEdit(event)}>
            <Pencil className="h-4 w-4" /> Editar
          </Button>
          <Button className="flex-1" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Folhinha do dia: dia da semana na tira de cima, número embaixo. Vermelha nas comissões. */
function DayLeaf({ date, highlight }: { date: string; highlight?: boolean }) {
  const d = new Date(date + "T12:00:00");
  const weekday = d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
  return (
    <div className={cn("w-11 shrink-0 overflow-hidden rounded-lg border bg-card text-center", highlight ? "border-red-200" : "border-border")}>
      <div className={cn("text-[11px] font-medium leading-4", highlight ? "bg-red-600 text-white" : "bg-muted text-muted-foreground")}>{weekday}</div>
      <div className={cn("font-serif text-lg font-semibold leading-7 tabular-nums", highlight ? "text-red-700" : "text-foreground")}>{d.getDate()}</div>
    </div>
  );
}

/** Linha compacta de evento para o celular: data em destaque à esquerda, toque para editar. */
function MobileEventRow({ event, onEdit, onDelete }: { event: EventItem; onEdit: () => void; onDelete: () => void }) {
  const time = event.event_time ? event.event_time.slice(0, 5) : null;

  return (
    <div className={cn("flex items-center gap-2 pl-3 pr-1 py-2.5", event.is_comissao && "bg-red-50 dark:bg-red-950")}>
      <button type="button" onClick={onEdit} className="flex flex-1 min-w-0 items-center gap-3 text-left">
        <DayLeaf date={event.event_date} highlight={event.is_comissao} />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-[15px] leading-snug line-clamp-2 text-foreground">{event.activity}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-muted-foreground min-w-0">
            {time && (
              <span className="shrink-0 tabular-nums">{time}</span>
            )}
            {event.is_comissao ? (
              <span className="font-medium text-red-700 dark:text-red-400">Comissão</span>
            ) : event.departments ? (
              <span className="flex items-center gap-1 min-w-0">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: event.departments.color }} />
                <span className="truncate">{event.departments.name}</span>
              </span>
            ) : null}
            {event.event_location && (
              <span className="flex items-center gap-1 min-w-0">
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">{event.event_location}</span>
              </span>
            )}
          </div>
        </div>
      </button>
      <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground" onClick={onEdit} aria-label="Editar evento">
        <Pencil className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive" onClick={onDelete} aria-label="Remover evento">
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}
