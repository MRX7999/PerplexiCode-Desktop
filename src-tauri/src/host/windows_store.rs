//! Credential Manager limits a generic credential blob to 2560 bytes. Use binary
//! chunks so UTF-8 strings survive arbitrary boundaries, including long cookie headers.
use super::KEY_ERROR;

const SIZE: usize = 2400;
const MAX_PARTS: usize = 256;
type Result<T> = std::result::Result<T, &'static str>;

pub(super) trait Store {
    fn get(&self, key: &str) -> Result<Option<Vec<u8>>>;
    fn put(&mut self, key: &str, bytes: &[u8]) -> Result<()>;
    fn delete(&mut self, key: &str) -> Result<()>;
}

#[cfg(windows)]
pub(super) struct Vault;

#[cfg(windows)]
impl Store for Vault {
    fn get(&self, key: &str) -> Result<Option<Vec<u8>>> {
        let entry = keyring::Entry::new(super::SERVICE, key).map_err(|_| KEY_ERROR)?;
        match entry.get_secret() {
            Ok(bytes) => Ok(Some(bytes)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err(KEY_ERROR),
        }
    }
    fn put(&mut self, key: &str, bytes: &[u8]) -> Result<()> {
        keyring::Entry::new(super::SERVICE, key)
            .and_then(|e| e.set_secret(bytes))
            .map_err(|_| KEY_ERROR)
    }
    fn delete(&mut self, key: &str) -> Result<()> {
        match keyring::Entry::new(super::SERVICE, key).and_then(|e| e.delete_credential()) {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err(KEY_ERROR),
        }
    }
}

// One small index commits all parts atomically. The inactive slot is staged
// first, so a failed write doesn't corrupt the previously readable credential.
fn index(store: &impl Store, key: &str) -> Result<Option<(u8, usize)>> {
    let Some(bytes) = store.get(&format!("index:{key}"))? else {
        return Ok(None);
    };
    let [slot @ 0..=1, hi, lo] = bytes[..] else {
        return Err(KEY_ERROR);
    };
    let count = u16::from_be_bytes([hi, lo]) as usize;
    if count > MAX_PARTS {
        return Err(KEY_ERROR);
    }
    Ok(Some((slot, count)))
}

pub(super) fn read(store: &impl Store, key: &str) -> Result<Option<String>> {
    let Some((slot, count)) = index(store, key)? else {
        return Ok(None);
    };
    let mut bytes = Vec::new();
    for i in 0..count {
        bytes.extend(
            store
                .get(&format!("part:{slot}:{i}:{key}"))?
                .ok_or(KEY_ERROR)?,
        );
    }
    String::from_utf8(bytes).map(Some).map_err(|_| KEY_ERROR)
}

pub(super) fn replace(store: &mut impl Store, key: &str, value: Option<&str>) -> Result<()> {
    let previous = index(store, key)?;
    let root = format!("index:{key}");
    if let Some(value) = value {
        let slot = previous.map_or(0, |(s, _)| 1 - s);
        let chunks = value.as_bytes().chunks(SIZE);
        if chunks.len() > MAX_PARTS {
            return Err(KEY_ERROR);
        }
        let [hi, lo] = (chunks.len() as u16).to_be_bytes();
        let mut staged = Vec::new();
        let result = (|| {
            for (i, bytes) in chunks.enumerate() {
                let name = format!("part:{slot}:{i}:{key}");
                store.put(&name, bytes)?;
                staged.push(name);
            }
            store.put(&root, &[slot, hi, lo])
        })();
        if result.is_err() {
            for name in staged {
                let _ = store.delete(&name);
            }
            return result;
        }
    } else {
        store.delete(&root)?;
    }
    if let Some((slot, count)) = previous {
        for i in 0..count {
            store.delete(&format!("part:{slot}:{i}:{key}"))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[derive(Default)]
    struct Memory {
        values: HashMap<String, Vec<u8>>,
        fail_commit: bool,
    }
    impl Store for Memory {
        fn get(&self, key: &str) -> Result<Option<Vec<u8>>> {
            Ok(self.values.get(key).cloned())
        }
        fn put(&mut self, key: &str, bytes: &[u8]) -> Result<()> {
            if self.fail_commit && key.starts_with("index:") {
                return Err(KEY_ERROR);
            }
            self.values.insert(key.into(), bytes.to_vec());
            Ok(())
        }
        fn delete(&mut self, key: &str) -> Result<()> {
            self.values.remove(key);
            Ok(())
        }
    }

    #[test]
    fn long_values_replace_rollback_and_delete() {
        let mut store = Memory::default();
        let value = format!("a{}", "Ж".repeat(5000));
        replace(&mut store, "test", Some(&value)).unwrap();
        assert!(store.values.values().all(|v| v.len() <= SIZE));
        assert_eq!(read(&store, "test").unwrap(), Some(value.clone()));
        store.fail_commit = true;
        assert!(replace(&mut store, "test", Some("other")).is_err());
        assert_eq!(read(&store, "test").unwrap(), Some(value));
        store.fail_commit = false;
        replace(&mut store, "test", Some("short")).unwrap();
        assert_eq!(read(&store, "test").unwrap().as_deref(), Some("short"));
        replace(&mut store, "test", None).unwrap();
        assert!(store.values.is_empty());
        assert_eq!(read(&store, "test").unwrap(), None);
    }
}
