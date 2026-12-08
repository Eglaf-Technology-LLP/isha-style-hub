import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { uploadShopMedia } from "@/lib/mediaStorage";

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  // "How to measure" picture under the size chart of this category's
  // products (migration 20261208231000). Null = none.
  how_to_measure_image_url?: string | null;
  // GST: the category's HSN code (see hsn_codes); its products are taxed at
  // that code's rate on the customer invoice.
  hsn_code_id?: string | null;
  // Where it shows on the storefront: a link in the site header, a tile on
  // the home page. Every category is in the listing page's filter anyway.
  show_in_header?: boolean;
  show_on_home?: boolean;
  created_at: string;
  updated_at: string;
}

export function useCategories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    try {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('name');

      if (error) throw error;
      setCategories(data || []);
    } catch (error) {
      console.error('Error fetching categories:', error);
      toast.error('Failed to load categories');
    } finally {
      setLoading(false);
    }
  };

  const addCategory = async (
    name: string,
    description?: string,
    imageFile?: File,
    imageUrl?: string,
    hsnCodeId?: string | null,
    placement?: { show_in_header: boolean; show_on_home: boolean },
    measureImageFile?: File,
  ) => {
    try {
      const slug = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

      // imageFile (a real upload) takes priority; imageUrl is the bulk-
      // import path, where a spreadsheet cell can only ever carry a URL,
      // never a file.
      let image_url = imageUrl || null;

      if (imageFile) {
        // Cloudflare R2 once it is set up, Supabase Storage until then.
        const url = await uploadShopMedia(imageFile, 'categories');
        if (!url) throw new Error('Category image upload failed');
        image_url = url;
      }
      let how_to_measure_image_url: string | null = null;
      if (measureImageFile) {
        how_to_measure_image_url = await uploadShopMedia(measureImageFile, 'categories');
        if (!how_to_measure_image_url) throw new Error('How to measure picture upload failed');
      }

      const { data, error } = await supabase
        .from('categories')
        .insert({
          name,
          slug,
          description: description || null,
          image_url,
          ...(how_to_measure_image_url ? { how_to_measure_image_url } : {}),
          hsn_code_id: hsnCodeId ?? null,
          ...(placement ?? {}),
        })
        .select()
        .single();

      if (error) throw error;

      setCategories([...categories, data]);
      toast.success('Category added successfully!');
      return data;
    } catch (error: any) {
      console.error('Error adding category:', error);
      if (error.code === '23505') {
        toast.error('A category with this name already exists');
      } else {
        toast.error('Failed to add category');
      }
      return null;
    }
  };

  // measureImageFile: a new "How to measure" picture; to remove it, pass
  // updates.how_to_measure_image_url = null.
  const updateCategory = async (id: string, updates: Partial<Category>, imageFile?: File, measureImageFile?: File) => {
    try {
      // updates.image_url already carries the bulk-import URL path when
      // set directly by the caller (no separate imageUrl param needed here
      // since, unlike addCategory, this already takes a full Partial<Category>).
      let image_url = updates.image_url;

      if (imageFile) {
        // Cloudflare R2 once it is set up, Supabase Storage until then.
        const url = await uploadShopMedia(imageFile, 'categories');
        if (!url) throw new Error('Category image upload failed');
        image_url = url;
      }
      let how_to_measure_image_url = updates.how_to_measure_image_url;
      if (measureImageFile) {
        const url = await uploadShopMedia(measureImageFile, 'categories');
        if (!url) throw new Error('How to measure picture upload failed');
        how_to_measure_image_url = url;
      }

      const { data, error } = await supabase
        .from('categories')
        .update({
          ...updates,
          image_url,
          how_to_measure_image_url,
          slug: updates.name ? updates.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') : undefined,
        })
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      setCategories(categories.map(c => c.id === id ? data : c));
      toast.success('Category updated successfully!');
      return data;
    } catch (error) {
      console.error('Error updating category:', error);
      toast.error('Failed to update category');
      return null;
    }
  };

  // Header / home page switches, saved as they're flipped (no toast for each).
  const setPlacement = async (id: string, patch: { show_in_header?: boolean; show_on_home?: boolean }) => {
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    const { error } = await supabase.from('categories').update(patch).eq('id', id);
    if (error) {
      console.error('Error updating category placement:', error);
      toast.error("Couldn't save that - please try again");
      fetchCategories();
      return false;
    }
    return true;
  };

  const deleteCategory = async (id: string) => {
    try {
      const { error } = await supabase
        .from('categories')
        .delete()
        .eq('id', id);

      if (error) throw error;

      setCategories(categories.filter(c => c.id !== id));
      toast.success('Category deleted successfully!');
      return true;
    } catch (error) {
      console.error('Error deleting category:', error);
      toast.error('Failed to delete category');
      return false;
    }
  };

  return {
    categories,
    loading,
    addCategory,
    updateCategory,
    setPlacement,
    deleteCategory,
    refetch: fetchCategories,
  };
}
