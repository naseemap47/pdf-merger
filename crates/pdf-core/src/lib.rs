use std::collections::BTreeMap;
use std::path::Path;

use lopdf::{Bookmark, Document, Object, ObjectId};

/// Filter CLI arguments to existing `.pdf` files.
pub fn filter_pdf_args(args: &[String]) -> Vec<String> {
    args.iter()
        .filter(|arg| {
            let p = Path::new(arg);
            p.is_file()
                && p.extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case("pdf"))
                    .unwrap_or(false)
        })
        .cloned()
        .collect()
}

/// Merge multiple PDF files in order into `output_path`.
pub fn merge_pdfs(files: &[String], output_path: &str) -> Result<(), String> {
    if files.len() < 2 {
        return Err("Please select at least 2 PDF files to merge.".to_string());
    }

    let mut documents = Vec::with_capacity(files.len());
    for path in files {
        let doc = Document::load(path)
            .map_err(|e| format!("Failed to load '{}': {}", path, e))?;
        documents.push(doc);
    }

    let mut max_id = 1;
    let mut pagenum = 1;
    let mut documents_pages = BTreeMap::new();
    let mut documents_objects = BTreeMap::new();

    for mut doc in documents {
        let mut first = false;
        doc.renumber_objects_with(max_id);
        max_id = doc.max_id + 1;

        documents_pages.extend(
            doc.get_pages()
                .into_iter()
                .map(|(_, object_id)| {
                    if !first {
                        let bookmark = Bookmark::new(
                            format!("Page_{}", pagenum),
                            [0.0, 0.0, 1.0],
                            0,
                            object_id,
                        );
                        doc.add_bookmark(bookmark, None);
                        first = true;
                        pagenum += 1;
                    }
                    (object_id, doc.get_object(object_id).unwrap().to_owned())
                })
                .collect::<BTreeMap<ObjectId, Object>>(),
        );
        documents_objects.extend(doc.objects);
    }

    let mut document = Document::with_version("1.5");
    let mut catalog_object: Option<(ObjectId, Object)> = None;
    let mut pages_object: Option<(ObjectId, Object)> = None;

    for (object_id, object) in documents_objects.iter() {
        match object.type_name().unwrap_or("") {
            "Catalog" => {
                catalog_object = Some((
                    if let Some((id, _)) = catalog_object {
                        id
                    } else {
                        *object_id
                    },
                    object.clone(),
                ));
            }
            "Pages" => {
                if let Ok(dictionary) = object.as_dict() {
                    let mut dictionary = dictionary.clone();
                    if let Some((_, ref old_obj)) = pages_object {
                        if let Ok(old_dict) = old_obj.as_dict() {
                            dictionary.extend(old_dict);
                        }
                    }
                    pages_object = Some((
                        if let Some((id, _)) = pages_object {
                            id
                        } else {
                            *object_id
                        },
                        Object::Dictionary(dictionary),
                    ));
                }
            }
            "Page" | "Outlines" | "Outline" => {}
            _ => {
                document.objects.insert(*object_id, object.clone());
            }
        }
    }

    let pages_object = pages_object.ok_or_else(|| "Pages root not found in PDF".to_string())?;
    let catalog_object =
        catalog_object.ok_or_else(|| "Catalog root not found in PDF".to_string())?;

    for (object_id, object) in documents_pages.iter() {
        if let Ok(dictionary) = object.as_dict() {
            let mut dictionary = dictionary.clone();
            dictionary.set("Parent", pages_object.0);
            document
                .objects
                .insert(*object_id, Object::Dictionary(dictionary));
        }
    }

    if let Ok(dictionary) = pages_object.1.as_dict() {
        let mut dictionary = dictionary.clone();
        dictionary.set("Count", documents_pages.len() as u32);
        dictionary.set(
            "Kids",
            documents_pages
                .keys()
                .map(|&id| Object::Reference(id))
                .collect::<Vec<_>>(),
        );
        document
            .objects
            .insert(pages_object.0, Object::Dictionary(dictionary));
    }

    if let Ok(dictionary) = catalog_object.1.as_dict() {
        let mut dictionary = dictionary.clone();
        dictionary.set("Pages", pages_object.0);
        dictionary.remove(b"Outlines");
        document
            .objects
            .insert(catalog_object.0, Object::Dictionary(dictionary));
    }

    document.trailer.set("Root", catalog_object.0);
    document.max_id = document.objects.len() as u32;
    document.renumber_objects();
    document.adjust_zero_pages();

    if let Some(n) = document.build_outline() {
        if let Ok(Object::Dictionary(dict)) = document.get_object_mut(catalog_object.0) {
            dict.set("Outlines", Object::Reference(n));
        }
    }

    document.compress();
    document
        .save(output_path)
        .map_err(|e| format!("Failed to save '{}': {}", output_path, e))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::dictionary;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_blank_pdf(path: &Path, page_count: usize) {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let mut kids = Vec::new();
        for _ in 0..page_count {
            let page_id = doc.add_object(dictionary! {
                "Type" => "Page",
                "Parent" => pages_id,
                "MediaBox" => vec![0.into(), 0.into(), 200.into(), 200.into()],
            });
            kids.push(page_id.into());
        }
        doc.objects.insert(
            pages_id,
            dictionary! {
                "Type" => "Pages",
                "Count" => page_count as i64,
                "Kids" => kids,
            }
            .into(),
        );
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc.save(path).expect("failed to save test pdf");
    }

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("pdf_core_test_{}_{}", name, nanos));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn merge_combines_pages_in_order() {
        let dir = temp_dir("merge");
        let p1 = dir.join("one.pdf");
        let p2 = dir.join("two.pdf");
        let out = dir.join("merged.pdf");

        make_blank_pdf(&p1, 2);
        make_blank_pdf(&p2, 3);

        let files = vec![p1.to_string_lossy().into(), p2.to_string_lossy().into()];
        merge_pdfs(&files, out.to_str().unwrap()).expect("merge failed");

        let merged = Document::load(&out).expect("failed to load merged pdf");
        assert_eq!(merged.get_pages().len(), 5);

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn merge_requires_at_least_two_files() {
        let err = merge_pdfs(&["only_one.pdf".into()], "out.pdf").unwrap_err();
        assert!(err.contains("at least 2"));
    }

    #[test]
    fn filter_pdf_args_keeps_only_existing_pdfs() {
        let dir = temp_dir("filter");
        let pdf = dir.join("doc.PDF");
        let txt = dir.join("note.txt");
        make_blank_pdf(&pdf, 1);
        fs::write(&txt, "hi").unwrap();

        let args = vec![
            pdf.to_string_lossy().into(),
            txt.to_string_lossy().into(),
            dir.join("missing.pdf").to_string_lossy().into(),
        ];
        let filtered = filter_pdf_args(&args);
        assert_eq!(filtered, vec![pdf.to_string_lossy().to_string()]);

        let _ = fs::remove_dir_all(dir);
    }
}

