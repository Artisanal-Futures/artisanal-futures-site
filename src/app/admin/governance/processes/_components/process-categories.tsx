"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

type Category = { id: string; name: string; description: string | null };

type Props = {
  processId: string;
  categories: Category[];
};

export function ProcessCategories({ processId, categories }: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const onDone = (message: string) => {
    toast.success(message);
    router.refresh();
  };
  const onError = (error: { message: string }) => toast.error(error.message);

  const create = api.governance.category.create.useMutation({
    onSuccess: ({ message }) => {
      setName("");
      setDescription("");
      onDone(message);
    },
    onError,
  });
  const update = api.governance.category.update.useMutation({
    onSuccess: ({ message }) => {
      setEditingId(null);
      onDone(message);
    },
    onError,
  });
  const remove = api.governance.category.delete.useMutation({
    onSuccess: ({ message }) => onDone(message),
    onError,
  });
  const reorder = api.governance.category.reorder.useMutation({
    onSuccess: ({ message }) => onDone(message),
    onError,
  });

  const move = (index: number, delta: -1 | 1) => {
    const ids = categories.map((c) => c.id);
    const swapWith = index + delta;
    if (swapWith < 0 || swapWith >= ids.length) return;
    [ids[index], ids[swapWith]] = [ids[swapWith]!, ids[index]!];
    reorder.mutate({ processId, orderedIds: ids });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Categories</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {categories.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No categories yet. Participants can still submit proposals without
            one.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {categories.map((category, index) => (
              <li key={category.id} className="p-3">
                {editingId === category.id ? (
                  <form
                    className="flex flex-col gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      update.mutate({
                        id: category.id,
                        name: editName,
                        description: editDescription || null,
                      });
                    }}
                  >
                    <Label htmlFor={`cat-name-${category.id}`}>Name</Label>
                    <Input
                      id={`cat-name-${category.id}`}
                      className="h-11"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                    <Label htmlFor={`cat-desc-${category.id}`}>
                      Description
                    </Label>
                    <Input
                      id={`cat-desc-${category.id}`}
                      className="h-11"
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                    />
                    <div className="flex gap-2">
                      <Button
                        type="submit"
                        className="h-11"
                        disabled={update.isPending}
                      >
                        Save
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{category.name}</p>
                      {category.description && (
                        <p className="text-muted-foreground text-sm">
                          {category.description}
                        </p>
                      )}
                    </div>
                    {index > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-11"
                        aria-label={`Move ${category.name} up`}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden />
                      </Button>
                    )}
                    {index < categories.length - 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-11"
                        aria-label={`Move ${category.name} down`}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden />
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11"
                      aria-label={`Edit ${category.name}`}
                      onClick={() => {
                        setEditingId(category.id);
                        setEditName(category.name);
                        setEditDescription(category.description ?? "");
                      }}
                    >
                      <Pencil className="h-4 w-4" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="hover:text-destructive size-11"
                      aria-label={`Remove ${category.name}`}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate({ id: category.id })}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate({
              processId,
              name,
              description: description || null,
            });
          }}
        >
          <Label htmlFor="new-category-name">New category</Label>
          <Input
            id="new-category-name"
            className="h-11"
            placeholder="e.g. Marketplace"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Label htmlFor="new-category-description">Description</Label>
          <Input
            id="new-category-description"
            className="h-11"
            placeholder="Optional"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div>
            <Button
              type="submit"
              variant="outline"
              className="h-11"
              disabled={create.isPending}
            >
              Add category
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
