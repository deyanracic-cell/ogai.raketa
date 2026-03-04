import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";

interface TestDataRow {
  id: string;
  input_data: string;
  query: string;
  result: string;
}

interface TestDataEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  testData: TestDataRow | null;
  onSave: (id: string, data: { input_data: string; query: string; result: string }) => Promise<void>;
}

export function TestDataEditDialog({
  open,
  onOpenChange,
  testData,
  onSave,
}: TestDataEditDialogProps) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (testData) {
      setQuery(testData.query || "");
      setResult(testData.result || "");
    }
  }, [testData]);

  const handleSave = async () => {
    if (!testData) return;
    setIsSaving(true);
    try {
      // Keep input_data unchanged, only update query and result
      await onSave(testData.id, { 
        input_data: testData.input_data, 
        query, 
        result 
      });
      onOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Редактирование Q&A</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="query">Вопрос</Label>
            <Input
              id="query"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Вопрос к тексту..."
              className="text-sm"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="result">Ответ</Label>
            <Input
              id="result"
              value={result}
              onChange={(e) => setResult(e.target.value)}
              placeholder="Ответ (1-3 слова)..."
              className="text-sm"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Сохранить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}