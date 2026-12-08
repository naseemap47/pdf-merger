#include <gio/gio.h>
#include <glib.h>
#include <nautilus-extension.h>
#include <string.h>

#define PDF_MERGER_BIN "/usr/bin/pdf-merger"

typedef struct {
    GObject parent_instance;
} PdfMergerMenuProvider;

typedef struct {
    GObjectClass parent_class;
} PdfMergerMenuProviderClass;

static GType provider_type = 0;

static gboolean is_pdf_filename(const char *name) {
    if (!name) return FALSE;
    size_t len = strlen(name);
    return len >= 4 && g_ascii_strcasecmp(name + len - 4, ".pdf") == 0;
}

static void free_str_ptr_array(gpointer data) {
    g_ptr_array_free((GPtrArray *)data, TRUE);
}

static void on_menu_activate(NautilusMenuItem *item, gpointer user_data) {
    (void)item;
    GPtrArray *paths = (GPtrArray *)user_data;
    if (!paths || paths->len == 0) return;

    /* Build argv: [PDF_MERGER_BIN, path1, path2, ..., NULL] */
    GPtrArray *argv = g_ptr_array_new();
    g_ptr_array_add(argv, (gpointer)PDF_MERGER_BIN);
    for (guint i = 0; i < paths->len; i++) {
        g_ptr_array_add(argv, g_ptr_array_index(paths, i));
    }
    g_ptr_array_add(argv, NULL);

    GError *error = NULL;
    if (!g_spawn_async(
            NULL,
            (gchar **)argv->pdata,
            NULL,
            G_SPAWN_SEARCH_PATH,
            NULL,
            NULL,
            NULL,
            &error)) {
        g_warning("pdf-merger: failed to launch %s: %s", PDF_MERGER_BIN,
                  error ? error->message : "unknown error");
        g_clear_error(&error);
    }

    g_ptr_array_free(argv, TRUE);
}

static GList *get_file_items(NautilusMenuProvider *provider, GList *files) {
    (void)provider;
    GPtrArray *pdf_paths = g_ptr_array_new_with_free_func(g_free);

    for (GList *l = files; l != NULL; l = l->next) {
        NautilusFileInfo *file = NAUTILUS_FILE_INFO(l->data);
        GFile *location = nautilus_file_info_get_location(file);
        if (!location) continue;

        char *path = g_file_get_path(location);
        g_object_unref(location);

        if (path && is_pdf_filename(path)) {
            g_ptr_array_add(pdf_paths, path);
        } else {
            g_free(path);
        }
    }

    if (pdf_paths->len == 0) {
        g_ptr_array_free(pdf_paths, TRUE);
        return NULL;
    }

    NautilusMenuItem *item = nautilus_menu_item_new(
        "PdfMergerExtension::MergeSelected",
        "Merge PDFs...",
        "Order and merge selected PDF files",
        "application-pdf"
    );

    g_signal_connect_data(
        item,
        "activate",
        G_CALLBACK(on_menu_activate),
        pdf_paths,
        (GClosureNotify)free_str_ptr_array,
        0
    );

    return g_list_append(NULL, item);
}

static GList *get_background_items(NautilusMenuProvider *provider,
                                   NautilusFileInfo *current_folder) {
    (void)provider;
    if (!current_folder) return NULL;

    GFile *location = nautilus_file_info_get_location(current_folder);
    if (!location) return NULL;

    char *folder_path = g_file_get_path(location);
    g_object_unref(location);
    if (!folder_path) return NULL;

    GPtrArray *pdf_paths = g_ptr_array_new_with_free_func(g_free);
    GDir *dir = g_dir_open(folder_path, 0, NULL);
    if (dir) {
        const char *entry;
        while ((entry = g_dir_read_name(dir)) != NULL) {
            if (is_pdf_filename(entry)) {
                g_ptr_array_add(pdf_paths, g_build_filename(folder_path, entry, NULL));
            }
        }
        g_dir_close(dir);
    }
    g_free(folder_path);

    if (pdf_paths->len == 0) {
        g_ptr_array_free(pdf_paths, TRUE);
        return NULL;
    }

    NautilusMenuItem *item = nautilus_menu_item_new(
        "PdfMergerExtension::MergeFolder",
        "Merge PDFs...",
        "Open PDF Merger with PDFs in this folder",
        "application-pdf"
    );

    g_signal_connect_data(
        item,
        "activate",
        G_CALLBACK(on_menu_activate),
        pdf_paths,
        (GClosureNotify)free_str_ptr_array,
        0
    );

    return g_list_append(NULL, item);
}

static void menu_provider_iface_init(NautilusMenuProviderInterface *iface) {
    iface->get_file_items = get_file_items;
    iface->get_background_items = get_background_items;
}

static void pdf_merger_menu_provider_class_init(PdfMergerMenuProviderClass *klass) {
    (void)klass;
}

static void pdf_merger_menu_provider_init(PdfMergerMenuProvider *self) {
    (void)self;
}

void nautilus_module_initialize(GTypeModule *module) {
    static const GTypeInfo info = {
        sizeof(PdfMergerMenuProviderClass),
        NULL,
        NULL,
        (GClassInitFunc)pdf_merger_menu_provider_class_init,
        NULL,
        NULL,
        sizeof(PdfMergerMenuProvider),
        0,
        (GInstanceInitFunc)pdf_merger_menu_provider_init,
        NULL
    };

    static const GInterfaceInfo iface_info = {
        (GInterfaceInitFunc)menu_provider_iface_init,
        NULL,
        NULL
    };

    provider_type = g_type_module_register_type(
        module,
        G_TYPE_OBJECT,
        "PdfMergerMenuProvider",
        &info,
        0
    );

    g_type_module_add_interface(
        module,
        provider_type,
        NAUTILUS_TYPE_MENU_PROVIDER,
        &iface_info
    );
}

void nautilus_module_shutdown(void) {}

void nautilus_module_list_types(const GType **types, int *num_types) {
    static GType type_list[1];
    type_list[0] = provider_type;
    *types = type_list;
    *num_types = 1;
}

